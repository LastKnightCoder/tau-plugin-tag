declare const __PLUGIN_META__: { id: string; name: string; version: string };

export const elementType = `${__PLUGIN_META__.id}.tag`;
export const toolId = `${__PLUGIN_META__.id}.create`;
