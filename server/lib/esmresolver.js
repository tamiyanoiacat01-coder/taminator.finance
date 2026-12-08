import path from 'path';

const handlersCache = {};

export function createStaticResolver(modulesMap = {}) {
  return function staticEsmResolver(handlersPath, route, apiDoc) {
    const { basePath, expressRoute, openApiRoute, method } = route;
    const pathKey = openApiRoute.substring(basePath.length);
    const schema = apiDoc.paths[pathKey][method.toLowerCase()];
    const oId = schema['x-eov-operation-id'] || schema['operationId'];
    const baseName = schema['x-eov-operation-handler'];

    if (oId && !baseName) {
      throw Error(`found x-eov-operation-id for route [${method} - ${expressRoute}]. x-eov-operation-handler required.`);
    }
    if (!oId && baseName) {
      throw Error(`found x-eov-operation-handler for route [${method} - ${expressRoute}]. x-eov-operation-id required.`);
    }
    if (!oId && !baseName) {
      throw Error(`x-eov-operation-handler and x-eov-operation-id required for route [${method} - ${expressRoute}].`);
    }

    const staticModule = modulesMap[baseName];
    if (staticModule) {
      if (!staticModule[oId]) {
        throw Error(`Could not find 'x-eov-operation-handler' with id ${oId} in module '${baseName}'.`);
      }
      return (req, res, next) => Promise.resolve(staticModule[oId](req, res, next)).catch(next);
    }

    const modulePath = path.join(handlersPath, `${baseName}.js`);
    if (!handlersCache[modulePath]) {
      handlersCache[modulePath] = import(modulePath);
    }

    return (req, res, next) => {
      handlersCache[modulePath]
        .then((module) => {
          if (!module[oId]) {
            throw Error(`Could not find 'x-eov-operation-handler' with id ${oId} in module '${baseName}'. Make sure operation '${oId}' defined in your API spec exists as a handler function in '${baseName}'.`);
          }
          return module[oId](req, res, next);
        })
        .catch(next);
    };
  };
}

export default createStaticResolver();
