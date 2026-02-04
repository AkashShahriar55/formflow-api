import { FormSchema, FormField } from '../form.entity';

export function flattenFields(schema: FormSchema): FormField[] {
  if (!schema || !schema.sections || !Array.isArray(schema.sections)) {
    return [];
  }
  return schema.sections.flatMap((s) => s.fields || []);
}
