// Per-contact external-use facts. Never a chip GPIO blacklist or route grant.
const pins=port=>Array.isArray(port?.pins)?port.pins:[];
export const reservedPins=port=>pins(port).filter(pin=>pin?.reserved===true);
export const reservedGpio=(port,gpio)=>Number.isInteger(gpio)&&reservedPins(port).some(pin=>pin.gpio===gpio);
export const externalGpioPins=port=>pins(port).filter(pin=>Number.isInteger(pin?.gpio)&&!reservedGpio(port,pin.gpio));
export const externalGpioAvailable=(port,gpio)=>Number.isInteger(gpio)&&externalGpioPins(port).some(pin=>pin.gpio===gpio);
export const reservedPinNames=port=>[...new Set(reservedPins(port).map(pin=>Number.isInteger(pin.gpio)?`GPIO ${pin.gpio}`:pin.name).filter(Boolean))];
export function routeUsesReservedPin(product,route){
  const port=product?.interfaces?.find(port=>port.id===route?.port&&port.external===true);
  return (route?.pins||(Number.isInteger(route?.pin)?[route.pin]:[])).some(pin=>reservedGpio(port,pin));
}
// Copy only restrictions onto already-declared profile GPIOs. Empty draft pin
// maps stay empty, and no signal/order/voltage/protocol is inferred from names.
export function withPinReservations(port,facts){
  if(!reservedPins(facts).length)return port;
  return {...port,pins:pins(port).map(pin=>reservedGpio(facts,pin?.gpio)?{...pin,reserved:true}:pin)};
}
