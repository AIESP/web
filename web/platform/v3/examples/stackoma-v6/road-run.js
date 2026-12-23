import {roadScenarioIds,roadScales} from './road-run-ids.js';
import {prepareRoadRoute} from '../../playground/road-route.js';
import {cornerRoute} from '../../playground/road-corners.js';
import {mountainRoute} from '../../playground/road-mountain.js';
import {pedestrianRoute} from '../../playground/road-pedestrian.js';
import {straightRoute} from '../../playground/road-straight.js';
import {tunnelRoute} from '../../playground/road-tunnel.js';
import {brakeRoute} from '../../playground/road-brake.js';

export {roadScenarioIds,roadScales};
export const roadSeries=Object.freeze({id:'road-series'});
const routes={
  'straight-lane':straightRoute,'bridge-deck':straightRoute,'tunnel-entry':tunnelRoute,
  'lead-braking':brakeRoute,'pedestrian-crosswalk':pedestrianRoute,
  'grade-control':mountainRoute,hairpin:mountainRoute,
  's-bend':cornerRoute,'double-lane-change':cornerRoute,
};
const prepared=new Map();
export function roadRoute(id){
  if(!roadScenarioIds.includes(id))throw new TypeError('Unknown road test.');
  if(!prepared.has(id)){
    prepared.set(id,prepareRoadRoute(routes[id](id)));
  }
  return prepared.get(id);
}

export function roadCriteria(course){
  return {gateCount:course.gates.length,maxAllowedErrorM:course.maxOffsetM,maxTimeS:course.maxTimeS,
    headingToleranceDeg:course.headingToleranceDeg,finishToleranceM:course.trafficStop?null:course.finishToleranceM,
    limits:structuredClone(course.limits??{}),stopCommand:course.park?'PARK':'STOP'};
}

const round=value=>Number(value.toFixed(4));
export function roadPlan(course){
  if(course===roadSeries){
    const vehicleScales={...roadScales};
    const scales=new Set(Object.values(vehicleScales));
    return {scenarioIds:[...roadScenarioIds],caseCount:roadScenarioIds.length,transition:'reset-start',
      vehicleScales,vehicleScale:scales.size===1?[...scales][0]:null};
  }
  return {...roadCriteria(course),lengthM:round(course.lengthM),checkpoints:course.gates.length,
    gates:course.gates.map(({id,stationM})=>({id,stationM:round(stationM)}))};
}

// The series is a sequence of separate trials. Never count a reset as part of
// a path, or expose a passing child result as the result of the whole job.
export function seriesResult(results,currentResult,stage=currentResult.stage,reason=currentResult.reason){
  const finished=results.at(-1)===currentResult;
  const cases=finished?results:[...results,currentResult];
  const caseIndex=cases.length-1,caseCount=roadScenarioIds.length;
  const sum=key=>round(cases.reduce((total,result)=>total+(result[key]??0),0));
  const passed=stage==='passed'&&results.length===caseCount&&results.every(r=>r.passed);
  return {
    scenarioId:roadSeries.id,...roadPlan(roadSeries),caseIndex,currentScenarioId:currentResult.scenarioId,
    currentResult,results:[...results],stage,reason,passed,active:!['failed','passed','interrupted'].includes(stage),
    guidance:'simulator-pose-to-firmware',
    progress:round((caseIndex+currentResult.progress)/caseCount),samples:sum('samples'),
    totalSimTimeS:sum('totalSimTimeS'),totalCourseDistanceM:sum('totalCourseDistanceM'),
    nativeTotalDistanceM:sum('nativeTotalDistanceM'),wheelStopConfirmed:cases.every(r=>r.wheelStopConfirmed),
    stopped:cases.every(r=>r.stopped),simulationPaused:currentResult.simulationPaused===true,
    driveIssued:cases.some(r=>r.driveIssued),nextStep:currentResult.nextStep??null,
  };
}
