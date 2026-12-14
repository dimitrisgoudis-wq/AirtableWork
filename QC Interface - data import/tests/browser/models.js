// The SDK's real model entrypoint can only be loaded inside an Airtable frame.
export const FieldType = new Proxy({}, {get: (_, key) => key});
