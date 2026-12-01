// Shared visual consumer selection. This does not load firmware or route input.
import {createStopwatchModel} from './stopwatch-model.js';
import {createPapermonoModel} from './papermono-model.js';
import {createGpsUnitModel} from './gps-model.js';
import {createManufacturerModel} from './manufacturer-model.js';

export function sceneModelFactoryFor(id) {
  if (id === 'm5stack-papermono') return createPapermonoModel;
  if (id === 'm5stack-stopwatch') return createStopwatchModel;
  if (id === 'm5stack-gps-u032-v11') return createGpsUnitModel;
  return createManufacturerModel;
}

export function createSceneProductModel(product, texture, context = {}) {
  const factory = sceneModelFactoryFor(product.id);
  if (factory === createManufacturerModel) return factory(product, texture, context);
  if (product.model?.unit !== undefined && product.model.unit !== 'mm') throw Error('Special product factories require their established physical model units');
  if (factory !== createGpsUnitModel) return factory(texture);
  // The accessory's established detailed visual factory has no host display or
  // buttons. Its separately used UART accessory/runtime definition is unchanged.
  return {...factory(), screen: null, buttons: [], connectors: {}};
}
