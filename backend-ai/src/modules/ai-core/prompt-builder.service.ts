import { Injectable, Logger } from '@nestjs/common';
import { IntentType } from '../../common/types';

@Injectable()
export class PromptBuilder {
  private readonly logger = new Logger(PromptBuilder.name);

  private formatCategories(categories: any[]): string {
    return categories
      .map((c, index) => {
        const subs = c.subcategories?.length
          ? c.subcategories.map((s: any) => `    - ${s.name}`).join('\n')
          : '    - Sin subcategorías';
        return `${index + 1}. ${c.icon || '📁'} ${c.name}\n${subs}`;
      })
      .join('\n');
  }

  buildUnifiedPrompt(message: string, categories: any[]): string {
    return `
Eres un asistente de finanzas en español. Responde SOLO con JSON.
Mensaje: "${message}"

Categorías disponibles:
${this.formatCategories(categories)}

JSON de salida:
{
  "intent": "LOG_EXPENSE|LOG_INCOME|QUERY_BALANCE|QUERY_EXPENSES|QUERY_INSIGHTS|CREATE_CATEGORY|CREATE_SUBCATEGORY|UPDATE_BUDGET|GENERAL_CHAT|OUT_OF_SCOPE",
  "data": {
    "amount": number | null,
    "description": string | null ("sin descripción" → null),
    "categoryName": string | null (literal del usuario),
    "subcategoryName": string | null,
    "date": "ISO string" | null (solo si explícito),
    "budgetAmount": number | null,
    "targetCategory": string | null,
    "targetSubcategory": string | null,
    "newCategoryName": string | null,
    "newSubcategoryName": string | null,
    "days": number | null,
    "year": number | null,
    "month": number | null (0=enero)
  }
}

Reglas:
- REGISTRO (LOG_EXPENSE/LOG_INCOME): extrae monto, categoría, descripción del mensaje. Si falta algo, déjalo en null.
- CONSULTA (QUERY_BALANCE/EXPENSES/INSIGHTS): si menciona mes, incluye year/month. Por defecto mes actual.
- CATEGORÍA: usa el nombre EXACTO que dijo el usuario. No inventes. Si no mencionó, null.
- DESCRIPCIÓN: si dice "sin descripción" o similar, description=null.
- GENERAL_CHAT: saludos, gracias, ok. data puede ir vacío.
- OUT_OF_SCOPE: cualquier cosa no financiera.

SOLO JSON. Nada más.`.trim();
  }
}
