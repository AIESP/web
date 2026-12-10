export function createStackomaV6System(plant=null) {
  const wheels = [
    {instanceId:'wheel-rf', port:'port-a', address:1},
    {instanceId:'wheel-lf', port:'mbus-uart', address:2},
    {instanceId:'wheel-lr', port:'mbus-uart', address:3},
    {instanceId:'wheel-rr', port:'port-a', address:4},
  ];
  return {type:'aiesp-system', version:1, electronics:{
    version:1, board:'core2-v11', port:'mbus',
    devices:[{instanceId:'servo2',kind:'pca9685',address:0x42,logicVoltageV:3.3,servoVoltageV:6}],
    rs485:wheels.map(wheel=>({...wheel,kind:'roller485-lite',supplyVoltageV:12})),
  }, plant};
}
