import { z } from 'zod';

// Logic schemas
export const LogicConditionZ = z.enum([
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'greater',
  'less',
  'is_empty',
  'is_not_empty',
]);

export const LogicRuleZ = z.object({
  sourceFieldId: z.string(),
  condition: LogicConditionZ,
  value: z.string(),
  action: z.enum(['show', 'hide', 'jump']),
  targetType: z.enum(['field', 'section']).optional(),
  targetId: z.string().optional(),
  targetFieldId: z.string().optional(), // kept for backward compat
});

export const FieldLogicZ = z.object({
  operator: z.enum(['and', 'or']),
  rules: z.array(LogicRuleZ),
});

// FormField schema - matches FormField interface exactly
export const FormFieldZ = z.object({
  id: z.string(),
  type: z.enum([
    'short_text',
    'long_text',
    'email',
    'multiple_choice',
    'dropdown',
    'rating',
    'number',
    'file_upload',
    'date',
    'phone',
    'yes_no',
    'statement',
    'url',
    'legal',
    'nps',
    'signature',
  ]),
  label: z.string(),
  description: z.string().optional(),
  required: z.boolean(),
  options: z.array(z.string()).optional(),
  maxRating: z.number().optional(),
  placeholder: z.string().optional(),
  hidden: z.boolean().optional(),
  defaultValue: z.string().optional(),
  logic: FieldLogicZ.optional(),
  acceptedFileTypes: z.string().optional(),
  maxFileSize: z.number().optional(),
  minValue: z.number().optional(),
  maxValue: z.number().optional(),
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  imageUrl: z.string().optional(),
});

// FormEnding schema - matches FormEnding interface exactly
export const FormEndingZ = z.object({
  type: z.enum(['message', 'redirect']),
  message: z.string().optional(),
  redirectUrl: z.string().optional(),
  buttonText: z.string().optional(),
  buttonUrl: z.string().optional(),
});

// FormSection schema - matches FormSection interface exactly
export const FormSectionZ = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  hidden: z.boolean().optional(),
  logic: FieldLogicZ.optional(),
  fields: z.array(FormFieldZ),
});

// FormSchema schema - matches FormSchema interface exactly
export const FormSchemaZ = z.object({
  sections: z.array(FormSectionZ),
  ending: FormEndingZ,
});

export type FormSchemaZodType = z.infer<typeof FormSchemaZ>;
export type FormSectionZodType = z.infer<typeof FormSectionZ>;
export type FormFieldZodType = z.infer<typeof FormFieldZ>;
export type FormEndingZodType = z.infer<typeof FormEndingZ>;
