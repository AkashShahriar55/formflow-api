import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { FormSchemaZ } from './form-schema.zod';
import { FormSchema } from '../forms/form.entity';
import { FormsService } from '../forms/forms.service';
import { migrateSchema } from '../forms/schema/migrateSchema';
import { flattenFields } from '../forms/schema/flattenFields';

@Injectable()
export class AiService {
  private llm: ChatOpenAI | null = null;

  constructor(
    private configService: ConfigService,
    private formsService: FormsService,
  ) {}

  private getLlm(): ChatOpenAI {
    if (!this.llm) {
      const apiKey = this.configService.get<string>('OPENAI_API_KEY');
      if (!apiKey) {
        throw new BadRequestException(
          'OPENAI_API_KEY is not configured. Please set it in your .env file.',
        );
      }

      this.llm = new ChatOpenAI({
        model: 'gpt-4o-mini',
        temperature: 0.7,
        openAIApiKey: apiKey,
      });
    }
    return this.llm;
  }

  async generateSchema(
    formId: string,
    userId: string,
    prompt: string,
    currentSchema?: FormSchema,
    history?: Array<{ role: 'user' | 'assistant'; content: string }>,
  ): Promise<{ schema: FormSchema; message: string; warnings: string[] }> {
    const warnings: string[] = [];
    // Migrate current schema if needed (safely handle any input shape)
    let migratedSchema: FormSchema | undefined;
    try {
      migratedSchema = currentSchema ? migrateSchema(currentSchema) : undefined;
    } catch {
      migratedSchema = undefined;
    }
    const migratedFields = migratedSchema ? flattenFields(migratedSchema) : [];
    const isRefinement = migratedFields.length > 0;

    // Build system prompt
    const systemPrompt = this.buildSystemPrompt(isRefinement);
    
    // Build user prompt with context
    const userPrompt = this.buildUserPrompt(prompt, migratedSchema, history);

    // Create prompt template
    const promptTemplate = ChatPromptTemplate.fromMessages([
      ['system', systemPrompt],
      ['human', userPrompt],
    ]);

    try {
      // Get LLM (will throw if API key not configured)
      const llm = this.getLlm();
      
      // First attempt
      let result = await this.generateWithRepair(promptTemplate, warnings, llm);
      
      // Normalize and validate
      result = this.normalizeSchema(result);
      
      // Save to database
      const updatedForm = await this.formsService.update(formId, userId, {
        schema: result,
      });

      const message = this.generateResponseMessage(result, isRefinement);

      return {
        schema: updatedForm.schema,
        message,
        warnings,
      };
    } catch (error) {
      throw new BadRequestException(
        `Failed to generate form schema: ${error.message}`,
      );
    }
  }

  private buildSystemPrompt(isRefinement: boolean): string {
    const baseRules = `
You are an expert form designer. Your task is to generate valid JSON for a form schema.

CRITICAL RULES:
1. Output ONLY valid JSON. No markdown code fences, no comments, no explanations outside the JSON.
2. Use only these 16 field types: short_text, long_text, email, multiple_choice, dropdown, rating, number, file_upload, date, phone, yes_no, statement, url, legal, nps, signature
3. Generate 5-10 fields by default (unless user specifies otherwise)
4. Use 'required' intelligently - not every field should be required
5. Each field MUST have a unique 'id' (you can use simple IDs like "field1", "field2", etc. - they will be normalized)
6. Each section MUST have a unique 'id' (you can use simple IDs like "sec1", "sec2", etc. - they will be normalized)
7. Use clear, concise labels (2-8 words) for both fields and sections
8. For multiple_choice and dropdown fields, include an 'options' array with 2-6 options
9. For rating and nps fields, include 'maxRating' (default 5 for rating, 10 for nps)
10. Default ending: {{ "type": "message", "message": "Thank you for your response!" }}
11. DO NOT generate conditional logic (logic field) - it's too complex and should be added manually
12. If user requests conditional logic, add a warning but don't implement it
13. By default, create 2 sections: "Basic Info" and "Details" (unless prompt is very short, then use 1 section)

${isRefinement ? 'REFINEMENT MODE: You are modifying an existing form. Preserve existing section and field IDs when possible, and only modify what the user requests.' : 'CREATION MODE: Create a new form from scratch based on the user\'s description. Organize fields into 2 sections by default: "Basic Info" and "Details".'}

OUTPUT FORMAT:
You must output a JSON object with this exact structure:
{{
  "sections": [
    {{
      "id": "string",
      "title": "string",
      "description": "string (optional)",
      "fields": [
        {{
          "id": "string",
          "type": "one of the 16 types",
          "label": "string",
          "required": boolean,
          ...other optional fields
        }}
      ]
    }}
  ],
  "ending": {{
    "type": "message" or "redirect",
    ...other optional fields
  }}
}}
`;

    return baseRules + '\n\n' + this.getFormatInstructions();
  }

  private buildUserPrompt(
    prompt: string,
    currentSchema?: FormSchema,
    history?: Array<{ role: 'user' | 'assistant'; content: string }>,
  ): string {
    let userPrompt = '';

    // Add conversation history if provided
    if (history && history.length > 0) {
      userPrompt += 'CONVERSATION HISTORY:\n';
      history.forEach((msg) => {
        userPrompt += `${msg.role.toUpperCase()}: ${msg.content}\n`;
      });
      userPrompt += '\n';
    }

    // Add current schema if refining
    if (currentSchema && flattenFields(currentSchema).length > 0) {
      userPrompt += 'CURRENT FORM SCHEMA:\n';
      // Escape curly braces for LangChain template parsing
      const schemaJson = JSON.stringify(currentSchema, null, 2);
      userPrompt += schemaJson.replace(/{/g, '{{').replace(/}/g, '}}');
      userPrompt += '\n\n';
      userPrompt += 'USER REQUEST: Modify the form above based on this request:\n';
    } else {
      userPrompt += 'USER REQUEST: Create a form based on this description:\n';
    }

    userPrompt += prompt;

    return userPrompt;
  }

  private async generateWithRepair(
    promptTemplate: ChatPromptTemplate,
    warnings: string[],
    llm: ChatOpenAI,
  ): Promise<FormSchema> {
    // First attempt
    let chain = promptTemplate.pipe(llm);
    let response = await chain.invoke({});
    let content = response.content as string;

    // Try to parse JSON (handle markdown fences if present)
    let jsonStr = content.trim();
    if (jsonStr.startsWith('```json')) {
      jsonStr = jsonStr.replace(/^```json\s*/, '').replace(/\s*```$/, '');
    } else if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```\s*/, '').replace(/\s*```$/, '');
    }

    let parsed: any;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      throw new Error(`Invalid JSON response: ${e.message}`);
    }

    // Validate with zod
    const validationResult = FormSchemaZ.safeParse(parsed);
    
    if (!validationResult.success) {
      // Repair pass
      warnings.push('Initial validation failed, attempting repair...');
      
      // Escape curly braces in JSON strings for LangChain template parsing
      const failedJson = JSON.stringify(parsed, null, 2).replace(/{/g, '{{').replace(/}/g, '}}');
      const errorsJson = JSON.stringify(validationResult.error.errors, null, 2).replace(/{/g, '{{').replace(/}/g, '}}');
      
      const repairPrompt = ChatPromptTemplate.fromMessages([
        ['system', 'You are a JSON repair assistant. Fix the JSON to match the schema exactly.'],
        [
          'human',
          `The following JSON failed validation:\n${failedJson}\n\nValidation errors:\n${errorsJson}\n\nPlease fix the JSON to match the schema exactly. Output ONLY the corrected JSON, no markdown.`,
        ],
      ]);

      const repairChain = repairPrompt.pipe(llm);
      const repairResponse = await repairChain.invoke({});
      let repairContent = repairResponse.content as string;

      // Clean up repair response
      if (repairContent.startsWith('```json')) {
        repairContent = repairContent.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      } else if (repairContent.startsWith('```')) {
        repairContent = repairContent.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }

      try {
        parsed = JSON.parse(repairContent);
      } catch (e) {
        throw new Error(`Repair failed: Invalid JSON after repair attempt`);
      }

      const repairValidation = FormSchemaZ.safeParse(parsed);
      if (!repairValidation.success) {
        throw new Error(
          `Validation failed after repair: ${JSON.stringify(repairValidation.error.errors)}`,
        );
      }

      parsed = repairValidation.data;
    } else {
      parsed = validationResult.data;
    }

    return parsed as FormSchema;
  }

  private normalizeSchema(schema: FormSchema): FormSchema {
    // Ensure sections exist
    if (!schema.sections || schema.sections.length === 0) {
      schema.sections = [
        {
          id: nanoid(10),
          title: 'Section 1',
          fields: [],
        },
      ];
    }

    // Ensure unique section IDs
    const usedSectionIds = new Set<string>();
    schema.sections = schema.sections.map((section, sectionIndex) => {
      if (!section.id || usedSectionIds.has(section.id)) {
        section.id = nanoid(10);
      }
      usedSectionIds.add(section.id);

      // Trim section title
      if (section.title) {
        section.title = section.title.trim();
      }

      // Ensure fields array exists
      if (!section.fields) {
        section.fields = [];
      }

      // Ensure unique field IDs within all sections
      const usedFieldIds = new Set<string>();
      section.fields = section.fields.map((field) => {
        if (!field.id || usedFieldIds.has(field.id)) {
          field.id = nanoid(10);
        }
        usedFieldIds.add(field.id);

        // Trim labels
        if (field.label) {
          field.label = field.label.trim();
        }

        // Ensure options for choice types
        if (
          (field.type === 'multiple_choice' || field.type === 'dropdown') &&
          (!field.options || field.options.length === 0)
        ) {
          field.options = ['Option 1', 'Option 2', 'Option 3'];
        }

        // Ensure maxRating for rating types
        if (field.type === 'rating' && !field.maxRating) {
          field.maxRating = 5;
        }
        if (field.type === 'nps' && !field.maxRating) {
          field.maxRating = 10;
        }

        return field;
      });

      return section;
    });

    // Ensure ending exists
    if (!schema.ending) {
      schema.ending = {
        type: 'message',
        message: 'Thank you for your response!',
      };
    }

    // Validate ending based on type
    if (schema.ending.type === 'message' && !schema.ending.message) {
      schema.ending.message = 'Thank you for your response!';
    }
    if (schema.ending.type === 'redirect' && !schema.ending.redirectUrl) {
      schema.ending.redirectUrl = 'https://example.com';
    }

    return schema;
  }

  private getFormatInstructions(): string {
    return `You must respond with valid JSON matching this structure:
{{
  "sections": [
    {{
      "id": "string (unique section identifier)",
      "title": "string (section title)",
      "description": "string (optional)",
      "fields": [
        {{
          "id": "string (unique identifier)",
          "type": "one of: short_text, long_text, email, multiple_choice, dropdown, rating, number, file_upload, date, phone, yes_no, statement, url, legal, nps, signature",
          "label": "string (question label)",
          "required": boolean,
          "description": "string (optional)",
          "options": ["string"] (required for multiple_choice and dropdown),
          "maxRating": number (required for rating and nps),
          "placeholder": "string (optional)",
          "defaultValue": "string (optional)",
          "acceptedFileTypes": "string (optional, for file_upload)",
          "maxFileSize": number (optional, for file_upload),
          "minValue": number (optional, for number),
          "maxValue": number (optional, for number),
          "minLength": number (optional, for text fields),
          "maxLength": number (optional, for text fields)
        }}
      ]
    }}
  ],
  "ending": {{
    "type": "message" or "redirect",
    "message": "string (required if type is message)",
    "redirectUrl": "string (required if type is redirect)",
    "buttonText": "string (optional)",
    "buttonUrl": "string (optional)"
  }}
}}`;
  }

  private generateResponseMessage(
    schema: FormSchema,
    isRefinement: boolean,
  ): string {
    const allFields = flattenFields(schema);
    const fieldCount = allFields.length;
    const sectionCount = schema.sections.length;
    const fieldTypes = allFields.map((f) => f.type).join(', ');
    
    if (isRefinement) {
      return `Updated the form. It now has ${sectionCount} section${sectionCount !== 1 ? 's' : ''} with ${fieldCount} field${fieldCount !== 1 ? 's' : ''}.`;
    } else {
      return `Created a form with ${sectionCount} section${sectionCount !== 1 ? 's' : ''} and ${fieldCount} field${fieldCount !== 1 ? 's' : ''}: ${fieldTypes}.`;
    }
  }
}
