import { FormSchema } from '../form.entity';

export function migrateSchema(schema: any): FormSchema {
  if (!schema) {
    return {
      sections: [],
      ending: { type: 'message', message: 'Thank you!' },
    };
  }
  if (schema.sections && Array.isArray(schema.sections)) {
    return schema as FormSchema;
  }
  // Legacy format: flat fields array → wrap in one section
  const fields = Array.isArray(schema.fields) ? schema.fields : [];
  return {
    sections: fields.length > 0
      ? [{ id: 'sec_default', title: 'Section 1', fields }]
      : [],
    ending: schema.ending || { type: 'message', message: 'Thank you!' },
  };
}
