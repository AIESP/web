import {paceLinkedGuests} from '../../linked-clock.js';

const PREFIX = '~AIESP_RADIO:';
const MAX_PAYLOAD_BYTES = 56;
const MAX_LINE_LENGTH = PREFIX.length + MAX_PAYLOAD_BYTES * 2 + 1;
const MAX_PENDING = 4;
const PAYLOAD = /^[a-f\d]+$/i;

function readLines(receive) {
  let partial = '';
  let discard = false;
  return {
    push(chunk) {
      let offset = 0;
      while (offset < chunk.length) {
        const end = chunk.indexOf('\n', offset);
        const length = (end === -1 ? chunk.length : end) - offset;
        if (!discard) {
          if (partial.length + length <= MAX_LINE_LENGTH) partial += chunk.slice(offset, offset + length);
          else discard = true;
        }
        if (end === -1) break;
        const line = partial.endsWith('\r') ? partial.slice(0, -1) : partial;
        if (!discard && line.startsWith(PREFIX)) {
          const payload = line.slice(PREFIX.length);
          if (payload.length <= MAX_PAYLOAD_BYTES * 2 && payload.length % 2 === 0 && PAYLOAD.test(payload)) {
            receive(PREFIX + payload + '\n');
          }
        }
        offset = end + 1;
        partial = '';
        discard = false;
      }
    },
    reset() {
      partial = '';
      discard = false;
    },
  };
}

// UART0 is only the carriage for the firmware's logical radio build. The
// payload is delivered unchanged, and only between explicitly linked guests.
export function createLogicalRadio({id, a, b}, runtimes) {
  const sides = [createSide(a, b), createSide(b, a)];
  let enabled = true;
  let open = false;
  let disposed = false;
  let generation = 0;
  let pacing=null;
  function unpair(){
    pacing?.close();
    pacing=null;
  }
  async function idle(){
    while (sides.some(side => side.sending)) await Promise.allSettled(sides.map(side => side.sending));
  }

  function createSide(from, to) {
    const side = {from, to, receiver:runtimes.get(to), queue:[], sent:0, dropped:0, sending:null};
    side.reader = readLines(line => accept(side, line));
    return side;
  }

  function accept(side, line) {
    if (!open || !enabled || disposed) return;
    if (side.queue.length === MAX_PENDING) {
      side.queue.shift();
      side.dropped++;
    }
    side.queue.push(line);
    void flush(side);
  }

  async function flush(side) {
    if (side.sending) return;
    while (side.queue.length && open && enabled && !disposed) {
      const data = side.queue.shift();
      const sendingGeneration = generation;
      side.sending = Promise.resolve().then(() => {
        if (!open || !enabled || disposed || sendingGeneration !== generation) return null;
        return side.receiver.input({type:'serial', port:'uart0', data, logicalLinkId:id});
      });
      try {
        const receipt = await side.sending;
        if (receipt?.accepted) side.sent++;
        else side.dropped++;
      } catch {
        side.dropped++;
      } finally {
        side.sending = null;
      }
    }
  }

  function clearPending() {
    generation++;
    for (const side of sides) {
      side.reader.reset();
      side.dropped += side.queue.length;
      side.queue.length = 0;
    }
  }

  function observe() {
    return {id, kind:'esp-now-logical', a, b, open, enabled, physicalRf:false,
      ...(pacing?{synchronizedIntervals:pacing.intervals}:{}),
      directions:sides.map(({from,to,sent,dropped}) => ({from,to,sent,dropped}))};
  }

  for (const side of sides) {
    side.unsubscribe = runtimes.get(side.from).subscribe(event => {
      if (event.type==='state' && event.state.status!=='running') unpair();
      if (open && enabled && event.type === 'serial' && event.source === 'uart0' && typeof event.data === 'string') {
        side.reader.push(event.data);
      }
    });
  }

  return {
    observe,
    setOpen(value) {
      open = value && !disposed;
      if (open) pacing??=paceLinkedGuests(runtimes.get(a),runtimes.get(b),idle);
      else {unpair();clearPending();}
    },
    async setEnabled(value) {
      enabled = value;
      if (!enabled) {
        clearPending();
        await Promise.allSettled(sides.map(side => side.sending));
      }
      return observe();
    },
    idle,
    dispose() {
      unpair();
      disposed = true;
      open = false;
      clearPending();
      for (const side of sides) side.unsubscribe();
    },
  };
}
