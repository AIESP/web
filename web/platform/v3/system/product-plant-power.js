export function openCircuitVoltage(curve, soc) {
  const index = curve.findIndex(([fraction]) => fraction >= soc);
  if (index <= 0) return curve[0][1];
  const [lo, vlo] = curve[index - 1];
  const [hi, vhi] = curve[index];
  return vlo + (vhi - vlo) * (soc - lo) / (hi - lo);
}

function sourceCurrent({openCircuitVoltageV, resistanceOhm, idleCurrentA}, busVoltageV) {
  return Math.max(0, (openCircuitVoltageV - busVoltageV) / resistanceOhm - idleCurrentA);
}

function solveBus(packs, powerW) {
  if (!packs.length) return 0;
  let high = Math.max(0, ...packs.map(pack => pack.openCircuitVoltageV - pack.resistanceOhm * pack.idleCurrentA));
  if (powerW === 0) return high;
  // Above half the highest open-circuit voltage, every forward-biased pack's
  // contribution to available power is nonincreasing with bus voltage.
  const powerAt = voltageV => voltageV * packs.reduce((sum, pack) => sum + sourceCurrent(pack, voltageV), 0);
  let low = high / 2;
  if (powerAt(low) < powerW) return 0;
  for (let i = 0; i < 28; i++) {
    const middle = (low + high) / 2;
    if (powerAt(middle) >= powerW) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

function arrangeRails(rails) {
  const ordered = new Map();
  const byId = new Map(rails.map(rail => [rail.id, rail]));
  const append = rail => {
    if (ordered.has(rail.id)) return;
    if (rail.inputRailId) append(byId.get(rail.inputRailId));
    ordered.set(rail.id, rail);
  };
  rails.forEach(append);
  return [...ordered.values()];
}

function planRails(rails, requests, environment, faultByRail, busVoltageV, driveAt) {
  const samples = new Map();
  for (const rail of rails) {
    const inputVoltageV = rail.inputRailId ? samples.get(rail.inputRailId).voltageV : busVoltageV;
    const fault = faultByRail.get(rail.id) ?? null;
    const enabled = environment.powerEnabled && environment.railEnabled[rail.id] !== false && !fault &&
      inputVoltageV >= rail.minimumInputVoltageV;
    const voltageV = enabled ? rail.voltageV : 0;
    const currentA = enabled ? rail.idleLoadA + requests.filter(request => request.spec.railId === rail.id)
      .reduce((sum, request) => sum + driveAt(request, voltageV).currentA, 0) : 0;
    samples.set(rail.id, {id:rail.id, inputRailId:rail.inputRailId ?? null, enabled, voltageV, currentA,
      inputVoltageV, inputPowerW:0, cutoff:fault});
  }
  let inputPowerW = 0;
  for (let i = rails.length - 1; i >= 0; i--) {
    const rail = rails[i];
    const sample = samples.get(rail.id);
    if (sample.currentA > rail.currentLimitA) return {overcurrent:rail.id};
    sample.inputPowerW = sample.voltageV * sample.currentA / rail.efficiency;
    if (rail.inputRailId) {
      const parent = samples.get(rail.inputRailId);
      if (parent.voltageV > 0) parent.currentA += sample.inputPowerW / parent.voltageV;
    } else {
      inputPowerW += sample.inputPowerW;
    }
  }
  return {samples, inputPowerW};
}

// An ideal-diode OR feeds regulated DC rails. Pack charge and current are
// independent and current cannot flow from a fuller pack into another pack.
export function createProductPowerNetwork(spec, driveAt) {
  const rails = arrangeRails(spec.rails);
  const packs = spec.packs.map(({id, battery}) => ({id, battery,
    remainingAh:battery.capacityAh * battery.initialSoc, cutoff:null}));
  const capacityAh = packs.reduce((sum, pack) => sum + pack.battery.capacityAh, 0);
  const railFaults = new Map();

  function withCharge({battery, power}) {
    const remainingAh = packs.reduce((sum, pack) => sum + pack.remainingAh, 0);
    return {
      battery:{...battery, remainingAh, soc:remainingAh / capacityAh, capacityAh},
      power:{...power, packs:power.packs.map((pack, i) => ({...pack,
        remainingAh:packs[i].remainingAh, soc:packs[i].remainingAh / packs[i].battery.capacityAh}))},
    };
  }

  function sample(environment, requests) {
    const available = () => packs.flatMap(pack => {
      const {id, battery, remainingAh} = pack;
      const openCircuitVoltageV = openCircuitVoltage(battery.openCircuitVoltageCurve, remainingAh / battery.capacityAh);
      if (remainingAh <= 0) pack.cutoff = 'depleted';
      if (openCircuitVoltageV < battery.cutoffVoltageV) pack.cutoff ??= 'undervoltage';
      if (pack.cutoff || !environment.powerEnabled || environment.packEnabled[id] === false) return [];
      return [{pack, id, openCircuitVoltageV, resistanceOhm:battery.internalResistanceOhm,
        idleCurrentA:battery.idleLoadA * openCircuitVoltageV / battery.nominalVoltageV}];
    });
    let active = available();
    let voltageV = 0;
    let plan;
    // Each retry trips one rail or removes a pack. They stay latched for
    // the run, so a regulator cannot chatter under an excessive load.
    for (let i = 0; i <= rails.length + packs.length; i++) {
      const noLoadVoltageV = solveBus(active, 0);
      plan = planRails(rails, requests, environment, railFaults, noLoadVoltageV, driveAt);
      if (plan.overcurrent) {
        railFaults.set(plan.overcurrent, 'overcurrent');
        continue;
      }
      voltageV = solveBus(active, plan.inputPowerW);
      const lowPacks = active.filter(input => (voltageV <= 0 || sourceCurrent(input, voltageV) > 1e-8) &&
        voltageV < input.pack.battery.cutoffVoltageV);
      if (lowPacks.length) {
        for (const {pack} of lowPacks) pack.cutoff = 'undervoltage';
        active = available();
        continue;
      }
      const lowRail = rails.find(rail => !rail.inputRailId && plan.samples.get(rail.id).enabled &&
        voltageV < rail.minimumInputVoltageV);
      if (lowRail) {
        railFaults.set(lowRail.id, 'undervoltage');
        continue;
      }
      plan = planRails(rails, requests, environment, railFaults, voltageV, driveAt);
      break;
    }
    const solved = new Map(active.map(input => [input.id, input]));
    const receipts = packs.map(pack => {
      const input = solved.get(pack.id);
      const {battery} = pack;
      const openCircuitVoltageV = openCircuitVoltage(battery.openCircuitVoltageCurve, pack.remainingAh / battery.capacityAh);
      const currentA = input && voltageV > 0 ? sourceCurrent(input, voltageV) : 0;
      const drawCurrentA = currentA + (input?.idleCurrentA ?? 0);
      return {id:pack.id, connected:environment.packEnabled[pack.id] !== false,
        enabled:!!input, cutoff:pack.cutoff, openCircuitVoltageV, currentA, drawCurrentA,
        voltageV:Math.max(0, openCircuitVoltageV - drawCurrentA * battery.internalResistanceOhm), capacityAh:battery.capacityAh};
    });
    const cutoff = voltageV > 0 || !environment.powerEnabled ? null :
      packs.find(pack => pack.cutoff === 'undervoltage')?.cutoff ??
      (packs.every(pack => pack.cutoff === 'depleted') ? 'depleted' : null);
    const currentA = receipts.reduce((total, pack) => total + pack.currentA, 0);
    const openCircuitVoltageV = Math.max(...receipts.map(pack => pack.openCircuitVoltageV));
    return withCharge({
      battery:{enabled:voltageV > 0, voltageV, currentA, openCircuitVoltageV, cutoff},
      power:{busVoltageV:voltageV, busCurrentA:currentA, packs:receipts, rails:[...plan.samples.values()]},
    });
  }

  function supplyFraction(provision, dt) {
    return Math.min(1, ...provision.power.packs.map((pack, i) => pack.drawCurrentA > 0
      ? packs[i].remainingAh / (pack.drawCurrentA * dt / 3600) : 1));
  }

  function discharge(provision, dt, fraction) {
    for (let i = 0; i < packs.length; i++) {
      const remaining = packs[i].remainingAh - provision.power.packs[i].drawCurrentA * dt * fraction / 3600;
      packs[i].remainingAh = remaining < 1e-12 ? 0 : remaining;
    }
    return withCharge(provision);
  }

  return {sample, supplyFraction, discharge};
}
