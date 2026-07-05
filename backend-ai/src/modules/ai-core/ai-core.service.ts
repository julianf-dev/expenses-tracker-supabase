import { Injectable, Logger } from '@nestjs/common';
import { AiProviderService } from './ai-provider.service';
import { PromptBuilder } from './prompt-builder.service';
import { ToolExecutor } from './tool-executor.service';
import { QuotaManager } from './quota-manager.service';
import { SupabaseService } from '../supabase/supabase.service';
import { FinancialSummaryService } from '../financial/financial-summary.service';
import { ToolsRegistry } from '../tools/tools.registry';
import { IntentType, ChannelMessage, ChannelResponse, ResponseStatus, ConversationState } from '../../common/types';
import { ToolResult } from '../tools/tool.interface';
import { SaveSessionTool } from '../tools/save-session.tool';
import { GetSessionsTool } from '../tools/get-sessions.tool';
import { DeleteSessionTool } from '../tools/delete-session.tool';

@Injectable()
export class AiCoreService {
  private readonly logger = new Logger(AiCoreService.name);
  private readonly SESSION_TTL_MS = 10 * 60 * 1000;

  constructor(
    private aiProvider: AiProviderService,
    private promptBuilder: PromptBuilder,
    private toolExecutor: ToolExecutor,
    private quota: QuotaManager,
    private supabase: SupabaseService,
    private summary: FinancialSummaryService,
    private toolsRegistry: ToolsRegistry,
    private saveSession: SaveSessionTool,
    private getSessions: GetSessionsTool,
    private deleteSession: DeleteSessionTool,
  ) {}

  async processMessage(message: ChannelMessage): Promise<ChannelResponse> {
    const startedAt = Date.now();
    this.logger.log(`Processing message from ${message.channel}: "${message.text}"`);

    try {
      const categories = await this.getCategories(message.userId);
      const activeSession = await this.getSessions.execute(message.userId, { channel: message.channel });
      const sessionData = message.metadata?.session || (activeSession.success ? activeSession.data : null);
      if (sessionData) {
        this.logger.log(`Active session found: intent=${sessionData.intent} state=${sessionData.state || 'none'}`);
      }

      if (sessionData && this.isSessionExpired(sessionData)) {
        this.logger.log('Active session expired, clearing it');
        await this.deleteSession.execute(message.userId, { channel: message.channel });
        return {
          text: 'La sesión anterior expiró. Empecemos de nuevo. ¿Qué quieres registrar?',
          status: ResponseStatus.SUCCESS,
          data: { intent: IntentType.GENERAL_CHAT, sessionExpired: true },
        };
      }

      if (sessionData && this.isTransactionResumeSession(sessionData)) {
        const resumed = await this.tryResumePendingFlow(message, sessionData, categories);
        if (resumed) {
          return resumed;
        }

        return this.buildPendingSessionPrompt(sessionData, categories);
      }

      if (this.isCategoryListRequest(message.text)) {
        return {
          text: this.buildCategoriesMessage(categories),
          status: ResponseStatus.SUCCESS,
          data: { intent: IntentType.GENERAL_CHAT },
        };
      }

      const deterministicIntent = this.detectDeterministicIntent(message.text);
      let intent: IntentType;
      let extractedData: Record<string, any>;

      if (deterministicIntent) {
        this.logger.log(`Deterministic intent (0 AI calls): ${deterministicIntent}`);
        intent = deterministicIntent;
        extractedData = { ...(sessionData?.pendingData || {}) };
        this.quota.recordSuccess();
      } else if (this.quota.isQuotaExceeded()) {
        this.logger.log('AI quota exceeded — using offline fallback');
        if (this.looksLikeTransaction(message.text)) {
          intent = this.looksLikeIncome(message.text) ? IntentType.LOG_INCOME : IntentType.LOG_EXPENSE;
          extractedData = {};
        } else {
          return this.quota.buildGeneralChatResponse(message.text);
        }
      } else {
        const prompt = this.promptBuilder.buildUnifiedPrompt(message.text, categories);
        this.logger.log(`Unified prompt: ${prompt.length} chars`);

        const aiStartedAt = Date.now();
        const result = await this.aiProvider.generateJson(prompt);
        this.logger.log(`AI completed in ${Date.now() - aiStartedAt}ms`);

        intent = result?.intent || IntentType.UNKNOWN;
        extractedData = { ...(sessionData?.pendingData || {}), ...(result?.data || {}) };

        if (intent === IntentType.OUT_OF_SCOPE && this.looksLikeTransaction(message.text)) {
          intent = this.looksLikeIncome(message.text) ? IntentType.LOG_INCOME : IntentType.LOG_EXPENSE;
        }

        this.quota.recordSuccess();
      }

      this.normalizeNegativeDescription(extractedData, message.text);

      if (sessionData && this.isTransactionResumeSession(sessionData)) {
        intent = sessionData.intent || intent;
      }

      const isQueryIntent = intent === IntentType.QUERY_BALANCE
        || intent === IntentType.QUERY_EXPENSES
        || intent === IntentType.QUERY_INSIGHTS;
      if (isQueryIntent) {
        const resolvedPeriod = this.resolveMonthFromText(message.text);
        if (resolvedPeriod) {
          extractedData.year = resolvedPeriod.year;
          extractedData.month = resolvedPeriod.month;
          this.logger.log(`Period resolved from text: ${this.formatPeriod(resolvedPeriod.year, resolvedPeriod.month)}`);
        }
        const finalYear = extractedData.year ?? new Date().getFullYear();
        const finalMonth = extractedData.month ?? new Date().getMonth();
        if (this.isFuturePeriod(finalYear, finalMonth)) {
          const now = new Date();
          return {
            text: `📅 *${capitalizeFirstLetter(this.formatPeriod(finalYear, finalMonth))}* — este mes aún no ha llegado. Te puedo mostrar datos hasta *${capitalizeFirstLetter(this.formatPeriod(now.getFullYear(), now.getMonth()))}*.`,
            status: ResponseStatus.SUCCESS,
            data: { intent, period: { year: finalYear, month: finalMonth, future: true } },
          };
        }
      }

      this.logger.log(`Analysis completed: intent=${intent}`);

      if (intent === IntentType.OUT_OF_SCOPE) {
        return {
          text: this.buildOutOfScopeResponse(),
          status: ResponseStatus.SUCCESS,
          data: { intent },
        };
      }

      const userTextCheck = this.validateCategoryAgainstUserText(message.text, extractedData);
      if (!userTextCheck.ok) {
        return {
          text: userTextCheck.error!,
          status: ResponseStatus.ERROR,
          data: { intent },
        };
      }

      const validation = this.validateTransactionData(intent, extractedData, categories);
      if (!validation.valid) {
        await this.savePendingSession(message.userId, message.channel, intent, extractedData, validation.queryDetails, validation.state);
        return {
          text: validation.question,
          status: ResponseStatus.NEEDS_MORE_INFO,
          data: { intent, queryDetails: validation.queryDetails },
        };
      }

      const toolResults = await this.executeToolsForIntent(intent, message.userId, extractedData, categories);
      if ((intent === IntentType.LOG_EXPENSE || intent === IntentType.LOG_INCOME) && !toolResults.some(r => r.success)) {
        this.logger.error(`Transaction tool failed for ${message.userId}: ${JSON.stringify(toolResults)}`);
        return {
          text: toolResults.find(r => !r.success)?.error || 'No pude guardar el movimiento. Inténtalo de nuevo.',
          status: ResponseStatus.ERROR,
          data: { intent, toolResults },
        };
      }

      const context = await this.buildContext(message.userId, intent, toolResults, categories);

      const answer = this.formatWhatsappAnswer(
        this.buildChannelResponse(intent, toolResults, extractedData, categories, message.text),
        categories,
      );

      if (intent === IntentType.LOG_EXPENSE || intent === IntentType.LOG_INCOME) {
        await this.deleteSession.execute(message.userId, { channel: message.channel });
      }

      return {
        text: answer,
        status: ResponseStatus.SUCCESS,
        data: { intent, toolResults: toolResults.map(r => r.data) },
      };
    } catch (error) {
      this.logger.error(`Error processing message after ${Date.now() - startedAt}ms`, error);

      if (this.isGeminiQuotaError(error)) {
        this.quota.recordError();
        return {
          text: 'La IA está temporalmente sin disponibilidad. Intenta de nuevo en unos minutos.',
          status: ResponseStatus.ERROR,
        };
      }

      return {
        text: 'Lo siento, tuve un problema procesando tu mensaje. Inténtalo de nuevo.',
        status: ResponseStatus.ERROR,
      };
    }
  }

  async generateInsights(transactions: any[], budgets: any[]) {
    const prompt = `
Analiza estos datos financieros:
Transacciones: ${JSON.stringify(transactions)}
Presupuestos: ${JSON.stringify(budgets)}

Genera un resumen, anomalías, pronóstico y 3 recomendaciones.
Responde en JSON con llaves: summary, anomalies, forecast, recommendations.
    `.trim();

    return this.aiProvider.generateJson(prompt);
  }

  private isGeminiQuotaError(error: any): boolean {
    const message = String(error?.message || '');
    return error?.status === 429 || message.includes('Quota exceeded') || message.includes('Too Many Requests');
  }

  private async executeToolsForIntent(
    intent: IntentType,
    userId: string,
    data: Record<string, any>,
    categories: any[],
  ): Promise<ToolResult[]> {
    switch (intent) {
      case IntentType.LOG_EXPENSE: {
        const cat = categories.find(c => c.name.toLowerCase() === data.categoryName?.toLowerCase());
        if (cat) {
          data.categoryId = cat.id;
          const sub = cat.subcategories?.find((s: any) => s.name.toLowerCase() === data.subcategoryName?.toLowerCase());
          if (sub) data.subcategoryId = sub.id;
        }
        const result = await this.toolExecutor.executeTool('createExpense', userId, data);

        if (result.success && data.categoryId) {
          const budgetCheck = await this.toolExecutor.executeTool('checkBudget', userId, {
            categoryId: data.categoryId,
            subcategoryId: data.subcategoryId,
            amount: data.amount,
          });
          return [result, budgetCheck];
        }
        return [result];
      }

      case IntentType.LOG_INCOME: {
        const cat = categories.find(c => c.name.toLowerCase() === data.categoryName?.toLowerCase());
        if (cat) {
          data.categoryId = cat.id;
          const sub = cat.subcategories?.find((s: any) => s.name.toLowerCase() === data.subcategoryName?.toLowerCase());
          if (sub) data.subcategoryId = sub.id;
        }
        return [await this.toolExecutor.executeTool('createIncome', userId, data)];
      }

      case IntentType.QUERY_BALANCE: {
        this.resolveCategoryIds(data, categories);
        const requestedCategory = String(data.categoryName || '').trim();
        const requestedSubcategory = String(data.subcategoryName || '').trim();
        if (requestedCategory && !data.categoryId) {
          const inferred = this.inferCategoryFromSubcategory(requestedCategory, categories);
          if (inferred) {
            data.categoryId = inferred.category.id;
            data.categoryName = inferred.category.name;
            data.subcategoryId = inferred.subcategory.id;
            data.subcategoryName = inferred.subcategory.name;
          } else {
            return [{ success: false, error: `No encontré "${requestedCategory}" como categoría ni como subcategoría.` }];
          }
        }
        if (requestedSubcategory && !data.subcategoryId) {
          return [{ success: false, error: `No encontré la subcategoría "${requestedSubcategory}"${data.categoryName ? ` en "${data.categoryName}"` : ''}.` }];
        }
        return [await this.toolExecutor.executeTool('getBalance', userId, data)];
      }

      case IntentType.QUERY_EXPENSES: {
        this.resolveCategoryIds(data, categories);
        const requestedCategory = String(data.categoryName || '').trim();
        const requestedSubcategory = String(data.subcategoryName || '').trim();
        if (requestedCategory && !data.categoryId) {
          const inferred = this.inferCategoryFromSubcategory(requestedCategory, categories);
          if (inferred) {
            data.categoryId = inferred.category.id;
            data.categoryName = inferred.category.name;
            data.subcategoryId = inferred.subcategory.id;
            data.subcategoryName = inferred.subcategory.name;
          } else {
            return [{ success: false, error: `No encontré "${requestedCategory}" como categoría ni como subcategoría.` }];
          }
        }
        if (requestedSubcategory && !data.subcategoryId) {
          return [{ success: false, error: `No encontré la subcategoría "${requestedSubcategory}"${data.categoryName ? ` en "${data.categoryName}"` : ''}.` }];
        }
        return [await this.toolExecutor.executeTool('getExpenses', userId, data)];
      }

      case IntentType.QUERY_INSIGHTS:
        return [await this.toolExecutor.executeTool('getInsights', userId, data)];

      case IntentType.CREATE_CATEGORY:
        return [await this.toolExecutor.executeTool('createCategory', userId, {
          name: data.newCategoryName,
          icon: data.icon,
          color: data.color,
        })];

      case IntentType.CREATE_SUBCATEGORY:
        return [await this.toolExecutor.executeTool('createSubcategory', userId, {
          categoryName: data.categoryName || data.targetCategory,
          subcategoryName: data.newSubcategoryName || data.subcategoryName,
        })];

      case IntentType.UPDATE_BUDGET: {
        const targetCat = categories.find(c => c.name.toLowerCase() === (data.targetCategory || data.categoryName)?.toLowerCase());
        const targetSub = targetCat?.subcategories?.find((s: any) => s.name.toLowerCase() === (data.targetSubcategory || data.subcategoryName)?.toLowerCase());
        return [await this.toolExecutor.executeTool('updateBudget', userId, {
          categoryId: targetCat?.id,
          subcategoryId: targetSub?.id,
          amount: data.budgetAmount || data.amount,
        })];
      }

      default:
        return [];
    }
  }

  private async buildContext(userId: string, intent: IntentType, toolResults: ToolResult[], categories: any[]): Promise<any> {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();

    const baseContext = {
      currentDate: now.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }),
      categories: categories.map(c => ({ name: c.name, icon: c.icon, subcategories: c.subcategories?.map((s: any) => s.name) })),
    };

    if (intent === IntentType.QUERY_BALANCE || intent === IntentType.QUERY_EXPENSES || intent === IntentType.QUERY_INSIGHTS) {
      const toolData = toolResults[0]?.data;
      if (toolData) {
        return { ...baseContext, financialData: toolData };
      }

      const summaryData = await this.summary.getMonthlySummary(userId, year, month);
      return { ...baseContext, financialData: summaryData };
    }

    if (toolResults.length > 0 && toolResults[0].data) {
      return { ...baseContext, toolResult: toolResults[0].data };
    }

    return baseContext;
  }

  private buildFallbackResponse(intent: IntentType, toolResults: ToolResult[], data: Record<string, any>): string {
    const first = toolResults[0];
    if (first?.message) return first.message;
    if (first?.data?.message) return first.data.message;

    if (intent === IntentType.GENERAL_CHAT) return 'Hola, ¿en qué te ayudo con tus finanzas?';
    if (intent === IntentType.OUT_OF_SCOPE) return this.buildOutOfScopeResponse();
    if (intent === IntentType.UNKNOWN) return this.buildOutOfScopeResponse();
    if (intent === IntentType.QUERY_BALANCE) return 'Ya consulté tu saldo.';
    if (intent === IntentType.QUERY_EXPENSES) return 'Ya consulté tus gastos.';
    if (intent === IntentType.QUERY_INSIGHTS) return 'Ya revisé tus insights.';
    if (intent === IntentType.LOG_EXPENSE || intent === IntentType.LOG_INCOME) return 'Movimiento registrado.';
    if (intent === IntentType.CREATE_CATEGORY || intent === IntentType.CREATE_SUBCATEGORY || intent === IntentType.UPDATE_BUDGET) return 'Cambios guardados.';
    return 'Listo.';
  }

  private buildChannelResponse(
    intent: IntentType,
    toolResults: ToolResult[],
    data: Record<string, any>,
    categories: any[],
    rawText: string = '',
  ): string {
    const first = toolResults[0];

    if (intent === IntentType.GENERAL_CHAT) {
      const explicit = data?.answer?.trim();
      if (explicit) return explicit;
      return this.buildGeneralChatFallback(rawText);
    }

    if (intent === IntentType.OUT_OF_SCOPE) {
      return this.buildOutOfScopeResponse();
    }

    if (intent === IntentType.UNKNOWN) {
      return this.buildOutOfScopeResponse();
    }

    if (intent === IntentType.LOG_EXPENSE || intent === IntentType.LOG_INCOME) {
      if (first?.message) return first.message;

      const categoryName = data.categoryName || 'sin categoría';
      const subcategoryName = data.subcategoryName ? ` > ${data.subcategoryName}` : '';
      const amount = data.amount ?? '';
      const description = data.description ?? '';

      return [
        '✅ Movimiento registrado',
        '',
        `💰 ${amount}`,
        `📝 ${description}`,
        `📁 ${categoryName}${subcategoryName}`,
      ].join('\n').trim();
    }

    if (intent === IntentType.CREATE_CATEGORY || intent === IntentType.CREATE_SUBCATEGORY || intent === IntentType.UPDATE_BUDGET) {
      return first?.message || 'Cambios guardados.';
    }

    if (intent === IntentType.QUERY_BALANCE || intent === IntentType.QUERY_EXPENSES || intent === IntentType.QUERY_INSIGHTS) {
      if (first?.message) return first.message;
      if (first?.data) return this.formatFinancialData(intent, first.data, data, categories);
      if (first?.error) return `❌ ${first.error}`;
      this.logger.warn(`Query returned no data and no error. Intent=${intent}, data=${JSON.stringify(data)}`);
      return 'No encontré información para tu consulta.';
    }

    if (intent === IntentType.GET_DEBT_INSIGHTS || intent === IntentType.RECOMMEND_DEBT_STRATEGY) {
      if (first?.message) return first.message;
      if (first?.data) {
        const d = first.data;
        const lines = [`📊 *Análisis de Deudas*`, ''];
        if (d.totalDebt !== undefined) lines.push(`💰 Deuda total: $${d.totalDebt}`);
        if (d.totalMinimumPayment !== undefined) lines.push(`💳 Cuota mínima total: $${d.totalMinimumPayment}`);
        if (d.availableExtra !== undefined) lines.push(`💵 Extra disponible: $${d.availableExtra}`);
        if (d.monthsWithExtra !== undefined) lines.push(`📅 Con extra: ${d.monthsWithExtra} meses`);
        if (d.monthsMinimumOnly !== undefined) lines.push(`📅 Solo mínimas: ${d.monthsMinimumOnly} meses`);
        if (d.extra50Months !== undefined) lines.push(`➕ Con $50 extra: ${d.extra50Months} meses`);
        if (d.extra100Months !== undefined) lines.push(`➕ Con $100 extra: ${d.extra100Months} meses`);
        if (d.recommendedStrategy) lines.push(``, `✅ *Recomendación:* ${d.recommendedStrategy === 'snowball' ? 'Bola de Nieve' : 'Prioridad Manual'}`);
        return lines.join('\n');
      }
      if (first?.error) return `❌ ${first.error}`;
      return 'Información de deudas consultada.';
    }

    return this.buildFallbackResponse(intent, toolResults, data);
  }

  private buildCategoriesMessage(categories: any[]): string {
    const lines = ['Las categorías disponibles son:'];

    for (const category of categories) {
      lines.push(``, `* ${category.name}`);

      const subs = category.subcategories || [];
      if (subs.length > 0) {
        for (const sub of subs) {
          lines.push(`  - ${sub.name}`);
        }
      }
    }

    return lines.join('\n').trim();
  }

  private buildOutOfScopeResponse(): string {
    return [
      'Eso está fuera del alcance de esta app.',
      '',
      'Puedo ayudarte con:',
      '- Registrar un gasto o ingreso',
      '- Consultar saldo',
      '- Ver gastos del mes',
      '- Listar categorías',
      '- Crear categoría o subcategoría',
      '- Revisar insights',
      '- Definir o cambiar presupuesto',
    ].join('\n');
  }

  private looksLikeTransaction(text: string): boolean {
    const normalized = text.toLowerCase();
    return /\b(registra|registrar|anota|anotar|gasto|gast[oé]|pagu[eé]|pagué|ingreso|cobré|cobre|recib[ií])\b/.test(normalized);
  }

  private looksLikeIncome(text: string): boolean {
    const normalized = text.toLowerCase();
    return /\b(ingreso|cobré|cobre|recib[ií]|me pagaron|salario|sueldo)\b/.test(normalized);
  }

  private detectDeterministicIntent(text: string): IntentType | null {
    const normalized = text.toLowerCase();

    if (/\b(ingreso|cobré|cobre|recib[ií]|me pagaron|salario|sueldo)\b/.test(normalized)) {
      return IntentType.LOG_INCOME;
    }

    if (/\b(registra(?:r)?\s+)?(un\s+)?(gasto|gast[oé]|pagu[eé]|pagué)\b/.test(normalized)) {
      return IntentType.LOG_EXPENSE;
    }

    return null;
  }

  private isNegativeDescription(text: string): boolean {
    const normalized = text.toLowerCase();
    const patterns = [
      /\bsin\s+(ninguna?\s+)?descripci[oó]n\b/,
      /\bomitir\s+descripci[oó]n\b/,
      /\bno\s+(me\s+)?pongas\s+descripci[oó]n\b/,
      /\bsin\s+detalle\b/,
      /\bsin\s+comentario\b/,
      /\bno\s+description\b/,
      /\bomitir\b/,
      /\b(ninguna?|ninguno|ningun[oa]?)\b\s*$/,
      /^(\s)*(nada|ninguna?|ninguno|omitir)\s*$/,
    ];
    return patterns.some(p => p.test(normalized));
  }

  private normalizeNegativeDescription(data: Record<string, any>, rawText: string): void {
    if (!data || !rawText) return;
    if (!this.isNegativeDescription(rawText)) return;

    data.skipDescription = true;
    const current = data.description;
    if (current == null || current === '') {
      data.description = null;
      return;
    }

    const currentStr = String(current).toLowerCase().trim();
    if (/^(sin|omitir|nada|ninguna?|ninguno|omit|none)\b/.test(currentStr)) {
      data.description = null;
    }
  }

  private getMissingTransactionFields(data: Record<string, any>): string[] {
    const missing: string[] = [];
    if (data.amount == null || data.amount === '') missing.push('amount');
    if (!String(data.categoryName || '').trim()) missing.push('categoryName');
    return missing;
  }

  private async tryResumePendingFlow(message: ChannelMessage, sessionData: any, categories: any[]): Promise<ChannelResponse | null> {
    const pendingData: Record<string, any> = { ...(sessionData?.pendingData || {}) };
    const intent = sessionData?.intent as IntentType | undefined;
    if (!intent) return null;

    const state = this.inferPendingState(sessionData, categories);
    const text = message.text.trim();
    const numericAmount = Number(text);
    const isTx = intent === IntentType.LOG_EXPENSE || intent === IntentType.LOG_INCOME;

    let advanced = false;
    let newState: ConversationState | undefined = state;

    if (isTx && state === 'awaiting_amount') {
      if (Number.isFinite(numericAmount) && numericAmount > 0) {
        pendingData.amount = numericAmount;
        newState = 'awaiting_category_choice';
        advanced = true;
      } else {
        return {
          text: 'Por favor ingresa un monto válido (número mayor a 0).',
          status: ResponseStatus.NEEDS_MORE_INFO,
          data: { intent, queryDetails: { target: 'AMOUNT' } },
        };
      }
    } else if (isTx && state === 'awaiting_description') {
      pendingData.description = text || null;
      newState = 'awaiting_category_choice';
      advanced = true;
    } else if (isTx && state === 'awaiting_description_opt') {
      if (this.isNegative(text) || this.isNegativeDescription(text || '')) {
        pendingData.description = null;
        pendingData.skipDescription = true;
        newState = undefined;
        advanced = true;
      } else if (this.isAffirmative(text)) {
        newState = 'awaiting_description_text';
        advanced = true;
        return {
          text: 'Escribe la descripción:',
          status: ResponseStatus.NEEDS_MORE_INFO,
          data: { intent, queryDetails: { target: 'DESCRIPTION' } },
        };
      } else if (text) {
        pendingData.description = text;
        newState = undefined;
        advanced = true;
      }
    } else if (isTx && state === 'awaiting_description_text') {
      if (this.isNegativeDescription(text || '')) {
        pendingData.description = null;
        pendingData.skipDescription = true;
      } else {
        pendingData.description = text || null;
      }
      newState = undefined;
      advanced = true;
    } else if (isTx && state === 'awaiting_category_choice') {
      const category = categories.find(c => c.name.toLowerCase() === text.toLowerCase());
      if (category) {
        pendingData.categoryName = category.name;
        if (category.subcategories?.length === 1) {
          pendingData.subcategoryName = category.subcategories[0].name;
          newState = 'awaiting_subcategory_confirmation';
        } else if (category.subcategories?.length > 1) {
          newState = 'awaiting_subcategory_choice';
        } else {
          newState = 'awaiting_description_opt';
        }
        advanced = true;
      } else {
        const inferred = this.inferCategoryFromSubcategory(text, categories);
        if (inferred) {
          pendingData.categoryName = inferred.category.name;
          pendingData.subcategoryName = inferred.subcategory.name;
          newState = 'awaiting_description_opt';
          advanced = true;
        } else {
          return {
            text: `No encontré *"${text}"* como categoría ni como subcategoría.\n\n${this.buildCategoriesMessage(categories)}`,
            status: ResponseStatus.NEEDS_MORE_INFO,
            data: { intent, queryDetails: { target: 'CATEGORY' } },
          };
        }
      }
    } else if (isTx && state === 'awaiting_category_creation_name') {
      if (this.isAffirmative(text)) {
        const categoryName = pendingData.categoryName;
        const result = await this.toolExecutor.executeTool('createCategory', message.userId, { name: categoryName });
        if (result.success) {
          this.appendCreatedCategory(categories, result.data);
          newState = 'awaiting_subcategory_choice';
          advanced = true;
        } else {
          return {
            text: result.error || 'No pude crear la categoría. Intenta de nuevo.',
            status: ResponseStatus.ERROR,
          };
        }
      } else if (this.isNegative(text)) {
        return {
          text: this.buildCategoriesMessage(categories),
          status: ResponseStatus.NEEDS_MORE_INFO,
          data: { intent, queryDetails: { target: 'CATEGORY' } },
        };
      }
    } else if (isTx && state === 'awaiting_subcategory_choice') {
      const category = categories.find(c => c.name.toLowerCase() === String(pendingData.categoryName).toLowerCase());
      const sub = category?.subcategories?.find((s: any) => s.name.toLowerCase() === text.toLowerCase());
      if (sub) {
        pendingData.subcategoryName = sub.name;
        newState = 'awaiting_description_opt';
        advanced = true;
      } else {
        const subLines = (category?.subcategories || []).map((s: any) => `- ${s.name}`).join('\n') || '- Sin subcategorías';
        return {
          text: `No encontré la subcategoría *${text}* en *${pendingData.categoryName}*.\n\nSubcategorías disponibles:\n\n${subLines}`,
          status: ResponseStatus.NEEDS_MORE_INFO,
          data: { intent, queryDetails: { target: 'SUBCATEGORY', categoryName: pendingData.categoryName } },
        };
      }
    } else if (isTx && state === 'awaiting_subcategory_confirmation') {
      if (this.isAffirmative(text)) {
        pendingData.confirmed = true;
        newState = 'awaiting_description_opt';
        advanced = true;
      } else if (text) {
        pendingData.subcategoryName = text;
        newState = 'awaiting_description_opt';
        advanced = true;
      }
    } else if (isTx && state === 'awaiting_subcategory_creation_name') {
      if (this.isAffirmative(text)) {
        const category = categories.find(c => c.name.toLowerCase() === String(pendingData.categoryName).toLowerCase());
        const result = await this.toolExecutor.executeTool('createSubcategory', message.userId, {
          categoryName: category?.name || pendingData.categoryName,
          subcategoryName: pendingData.subcategoryName,
        });
        if (result.success) {
          this.appendCreatedSubcategory(categories, category?.name || pendingData.categoryName, result.data);
          newState = 'awaiting_description_opt';
          advanced = true;
        } else {
          return {
            text: result.error || 'No pude crear la subcategoría. Intenta de nuevo.',
            status: ResponseStatus.ERROR,
          };
        }
      } else if (this.isNegative(text)) {
        return {
          text: this.buildPendingSessionPrompt(sessionData, categories).text,
          status: ResponseStatus.NEEDS_MORE_INFO,
          data: { intent, queryDetails: sessionData.queryDetails },
        };
      }
    }

    if (advanced) {
      pendingData.state = newState;
      await this.savePendingSession(message.userId, message.channel, intent, pendingData, sessionData.queryDetails, newState);
    }

    const validation = this.validateTransactionData(intent, pendingData, categories, newState);
    if (!validation.valid) {
      await this.savePendingSession(message.userId, message.channel, intent, pendingData, validation.queryDetails, validation.state);
      return {
        text: validation.question,
        status: ResponseStatus.NEEDS_MORE_INFO,
        data: { intent, queryDetails: validation.queryDetails },
      };
    }

    const toolResults = await this.executeToolsForIntent(intent, message.userId, pendingData, categories);
    const answer = this.formatWhatsappAnswer(this.buildChannelResponse(intent, toolResults, pendingData, categories, message.text), categories);
    await this.deleteSession.execute(message.userId, { channel: message.channel });

    return {
      text: answer,
      status: ResponseStatus.SUCCESS,
      data: { intent, toolResults: toolResults.map(r => r.data) },
    };
  }

  private isSessionExpired(sessionData: any): boolean {
    const lastUpdate = sessionData?.lastUpdate;
    if (!lastUpdate) return false;

    const lastUpdateMs = Date.parse(lastUpdate);
    if (Number.isNaN(lastUpdateMs)) return false;

    return Date.now() - lastUpdateMs > this.SESSION_TTL_MS;
  }

  private buildPendingSessionPrompt(sessionData: any, categories: any[]): ChannelResponse {
    const state = this.inferPendingState(sessionData, categories);
    const pendingData = sessionData?.pendingData || {};
    const categoryName = pendingData.categoryName || sessionData?.queryDetails?.categoryName;
    const category = categories.find(c => c.name.toLowerCase() === String(categoryName || '').toLowerCase());

    if (state === 'awaiting_amount') {
      return {
        text: '¿Cuál fue el monto?',
        status: ResponseStatus.NEEDS_MORE_INFO,
        data: { intent: sessionData?.intent, queryDetails: { target: 'AMOUNT' } },
      };
    }

    if (state === 'awaiting_category_choice') {
      return {
        text: this.buildCategoriesMessage(categories),
        status: ResponseStatus.NEEDS_MORE_INFO,
        data: { intent: sessionData?.intent, queryDetails: { target: 'CATEGORY' } },
      };
    }

    if (state === 'awaiting_category_creation_name') {
      return {
        text: `No encontré la categoría *${pendingData.categoryName || 'indicada'}*. ¿Quieres que la cree con ese nombre?`,
        status: ResponseStatus.NEEDS_MORE_INFO,
        data: { intent: sessionData?.intent, queryDetails: { target: 'CATEGORY', createIfMissing: true, categoryName: pendingData.categoryName } },
      };
    }

    if (state === 'awaiting_subcategory_confirmation') {
      const sub = category?.subcategories?.[0];
      return {
        text: sub
          ? `La categoría *${category.name}* tiene una sola subcategoría: *${sub.name}*. ¿La confirmas?`
          : `¿Confirmas la subcategoría *${pendingData.subcategoryName || 'indicada'}*?`,
        status: ResponseStatus.NEEDS_MORE_INFO,
        data: { intent: sessionData?.intent, queryDetails: { target: 'SUBCATEGORY', categoryName: category?.name || categoryName } },
      };
    }

    if (state === 'awaiting_subcategory_choice') {
      const subLines = (category?.subcategories || []).map((s: any) => `- ${s.name}`).join('\n') || '- Sin subcategorías';
      return {
        text: `La categoría *${category?.name || categoryName}* tiene estas subcategorías:\n\n${subLines}\n\n¿Cuál deseas usar?`,
        status: ResponseStatus.NEEDS_MORE_INFO,
        data: { intent: sessionData?.intent, queryDetails: { target: 'SUBCATEGORY', categoryName: category?.name || categoryName } },
      };
    }

    if (state === 'awaiting_subcategory_creation_name') {
      return {
        text: `No encontré la subcategoría *${pendingData.subcategoryName || 'indicada'}* en *${category?.name || categoryName}*. ¿Quieres que la cree?`,
        status: ResponseStatus.NEEDS_MORE_INFO,
        data: { intent: sessionData?.intent, queryDetails: { target: 'SUBCATEGORY', categoryName: category?.name || categoryName, createIfMissing: true, subcategoryName: pendingData.subcategoryName } },
      };
    }

    return {
      text: 'Aún necesito un dato para continuar.',
      status: ResponseStatus.NEEDS_MORE_INFO,
      data: { intent: sessionData?.intent, queryDetails: sessionData?.queryDetails },
    };
  }

  private isAffirmative(text: string): boolean {
    const normalized = text.trim().toLowerCase();
    return ['si', 'sí', 's', 'ok', 'vale', 'confirmo', 'claro', 'yes'].includes(normalized);
  }

  private isNegative(text: string): boolean {
    const normalized = text.trim().toLowerCase();
    return ['no', 'nop', 'nope', 'cancelar', 'cancela'].includes(normalized);
  }

  private appendCreatedCategory(categories: any[], created: any): void {
    if (!created?.id || !created?.name) return;
    if (categories.some(c => c.id === created.id || c.name.toLowerCase() === created.name.toLowerCase())) return;
    categories.push({ ...created, subcategories: created.subcategories || [] });
  }

  private appendCreatedSubcategory(categories: any[], categoryName: string, created: any): void {
    if (!created?.name || !categoryName) return;

    const category = categories.find(c => c.name.toLowerCase() === categoryName.toLowerCase());
    if (!category) return;

    category.subcategories = category.subcategories || [];
    if (category.subcategories.some((s: any) => s.name.toLowerCase() === created.name.toLowerCase())) return;

    category.subcategories.push({
      id: created.id || Date.now().toString(),
      name: created.name,
      categoryId: category.id,
    });
  }

  private inferPendingState(sessionData: any, categories: any[]): ConversationState | undefined {
    if (!sessionData) return undefined;

    const explicitState = sessionData.state as ConversationState | undefined;
    if (explicitState) return explicitState;

    const target = sessionData.queryDetails?.target;
    const createIfMissing = !!sessionData.queryDetails?.createIfMissing;
    const pendingData = sessionData.pendingData || {};
    const categoryName = pendingData.categoryName || sessionData.queryDetails?.categoryName;

    if (target === 'AMOUNT') return 'awaiting_amount';

    if (target === 'CATEGORY') {
      return createIfMissing ? 'awaiting_category_creation_name' : 'awaiting_category_choice';
    }

    if (target === 'SUBCATEGORY') {
      if (createIfMissing) return 'awaiting_subcategory_creation_name';

      const category = categories.find(c => c.name.toLowerCase() === String(categoryName || '').toLowerCase());
      if ((category?.subcategories || []).length === 1) {
        return 'awaiting_subcategory_confirmation';
      }

      return 'awaiting_subcategory_choice';
    }

    if (pendingData.amount == null) return 'awaiting_amount';
    if (!pendingData.categoryName) return 'awaiting_category_choice';
    if (!pendingData.subcategoryName) return 'awaiting_subcategory_choice';

    return undefined;
  }

  private isTransactionResumeSession(sessionData: any): boolean {
    return [
      'awaiting_amount',
      'awaiting_description',
      'awaiting_description_opt',
      'awaiting_description_text',
      'awaiting_category_choice',
      'awaiting_category_creation_name',
      'awaiting_subcategory_choice',
      'awaiting_subcategory_confirmation',
      'awaiting_subcategory_creation_name',
    ].includes(sessionData?.state);
  }

  private validateTransactionData(intent: IntentType, data: Record<string, any>, categories: any[], currentState?: ConversationState): { valid: boolean; question?: string; queryDetails?: any; state?: ConversationState } {
    if (intent !== IntentType.LOG_EXPENSE && intent !== IntentType.LOG_INCOME) {
      return { valid: true };
    }

    if (!data.amount) {
      return { valid: false, question: '¿Cuál fue el monto?', queryDetails: { target: 'AMOUNT' }, state: 'awaiting_amount' };
    }

    if (!data.categoryName && data.subcategoryName) {
      const inferred = this.inferCategoryFromSubcategory(data.subcategoryName, categories);
      if (inferred) {
        data.categoryName = inferred.category.name;
        data.categoryId = inferred.category.id;
        data.subcategoryId = inferred.subcategory.id;
      }
    }

    if (!data.categoryName) {
      return { valid: false, question: this.buildCategoriesMessage(categories), queryDetails: { target: 'CATEGORY' }, state: 'awaiting_category_choice' };
    }

    let category = categories.find(c => c.name.toLowerCase() === String(data.categoryName).toLowerCase());
    if (!category) {
      const inferred = this.inferCategoryFromSubcategory(data.categoryName, categories);
      if (inferred) {
        data.categoryName = inferred.category.name;
        data.categoryId = inferred.category.id;
        data.subcategoryName = inferred.subcategory.name;
        data.subcategoryId = inferred.subcategory.id;
        category = inferred.category;
      }
    }
    if (!category) {
      return {
        valid: false,
        question: `No encontré *"${data.categoryName}"* como categoría ni como subcategoría.\n\n¿Quieres elegir otra? Estas son las categorías disponibles:\n\n${this.buildCategoriesMessage(categories)}`,
        queryDetails: { target: 'CATEGORY', categoryName: data.categoryName },
        state: 'awaiting_category_choice',
      };
    }

    if (!data.subcategoryName) {
      const subLines = (category.subcategories || []).map((s: any) => `- ${s.name}`).join('\n') || '- Sin subcategorías';
      if ((category.subcategories || []).length === 1) {
        return {
          valid: false,
          question: `La categoría *${category.name}* tiene una sola subcategoría:\n\n${subLines}\n\n¿La confirmas?`,
          queryDetails: { target: 'SUBCATEGORY', categoryName: category.name },
          state: 'awaiting_subcategory_confirmation',
        };
      }
      return {
        valid: false,
        question: `La categoría *${category.name}* tiene estas subcategorías:\n\n${subLines}\n\n¿Cuál deseas usar?`,
        queryDetails: { target: 'SUBCATEGORY', categoryName: category.name },
        state: 'awaiting_subcategory_choice',
      };
    }

    const sub = category.subcategories?.find((s: any) => s.name.toLowerCase() === String(data.subcategoryName).toLowerCase());
    if (!sub) {
      const subLines = (category.subcategories || []).map((s: any) => `- ${s.name}`).join('\n') || '- Sin subcategorías';
      return {
        valid: false,
        question: `No encontré la subcategoría *${data.subcategoryName}* en *${category.name}*.\n\nSubcategorías disponibles:\n\n${subLines}\n\n¿Quieres crear esa subcategoría?`,
        queryDetails: { target: 'SUBCATEGORY', categoryName: category.name, createIfMissing: true, subcategoryName: data.subcategoryName },
        state: 'awaiting_subcategory_creation_name',
      };
    }

    if (!data.description && !data.skipDescription) {
      return {
        valid: false,
        question: '¿Quieres agregar una descripción? Si no, dime "no" o "sin descripción".',
        queryDetails: { target: 'DESCRIPTION' },
        state: 'awaiting_description_opt',
      };
    }

    return { valid: true };
  }

  private inferCategoryFromSubcategory(name: string, categories: any[]): { category: any; subcategory: any } | null {
    if (!name) return null;
    const normalized = String(name).toLowerCase();
    for (const cat of categories) {
      const sub = cat.subcategories?.find((s: any) => s.name.toLowerCase() === normalized);
      if (sub) return { category: cat, subcategory: sub };
    }
    return null;
  }

  private async savePendingSession(userId: string, channel: any, intent: IntentType, pendingData: Record<string, any>, queryDetails: any, state?: ConversationState) {
    await this.saveSession.execute(userId, {
      channel,
      data: {
        intent,
        pendingData,
        queryDetails,
        state,
      },
    });
  }

  private isCategoryListRequest(text: string): boolean {
    const normalized = text.toLowerCase();
    return normalized.includes('categor') && (
      normalized.includes('lista') ||
      normalized.includes('mostrar') ||
      normalized.includes('cuáles') ||
      normalized.includes('cuales')
    );
  }

  private formatWhatsappAnswer(answer: string, categories: any[]): string {
    const text = String(answer).trim();

    if (/categor[ií]as disponibles/i.test(text)) {
      return this.buildCategoriesMessage(categories);
    }

    return text
      .replace(/\s*[-•]\s*/g, '\n- ')
      .replace(/\s*\(\s*/g, ' (')
      .replace(/\s*\)\s*/g, ')')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  private async getCategories(userId: string): Promise<any[]> {
    const { data: cats, error: catsError } = await this.supabase.client
      .from('categories')
      .select('*')
      .eq('user_id', userId);

    if (catsError) throw catsError;

    const { data: subs, error: subsError } = await this.supabase.client
      .from('subcategories')
      .select('*');

    if (subsError) throw subsError;

    return (cats || []).map(cat => ({
      id: cat.id,
      name: cat.name,
      icon: cat.icon,
      color: cat.color,
      type: cat.type,
      excludeFromBudget: cat.exclude_from_budget,
      createdAt: cat.created_at,
      subcategories: (subs || [])
        .filter(s => s.category_id === cat.id)
        .map(s => ({ id: s.id, name: s.name, categoryId: s.category_id })),
    }));
  }

  private buildGeneralChatFallback(text: string): string {
    const normalized = text.toLowerCase().trim();
    if (!normalized) return '¿En qué te ayudo con tus finanzas?';
    if (/gracias|thanks|thx|te agradezco/.test(normalized)) {
      return '¡De nada! ¿Necesitas algo más?';
    }
    if (/^(hola|buen[oa]s?|saludos|hi|hello|qué tal|que tal)/.test(normalized)) {
      return '¡Hola! ¿En qué te ayudo con tus finanzas?';
    }
    if (/adios|chao|chau|hasta luego|hasta pronto|bye|nos vemos/.test(normalized)) {
      return '¡Hasta pronto! Aquí estaré cuando necesites.';
    }
    if (/^(ok|perfecto|listo|dale|genial|buen[íi]simo|excelente)\b/.test(normalized)) {
      return '👍 ¿Algo más en lo que te pueda ayudar?';
    }
    if (/\?$/.test(normalized)) {
      return 'No estoy seguro de entender. ¿Quieres registrar un gasto, consultar tu balance o algo más?';
    }
    return '¿En qué te ayudo con tus finanzas?';
  }

  private resolveCategoryIds(data: Record<string, any>, categories: any[]): void {
    if (data.categoryName && !data.categoryId) {
      const cat = categories.find(c => c.name.toLowerCase() === String(data.categoryName).toLowerCase());
      if (cat) data.categoryId = cat.id;
    }
    if (data.subcategoryName && !data.subcategoryId) {
      const subName = String(data.subcategoryName).toLowerCase();
      const owningCat = data.categoryId
        ? categories.find(c => c.id === data.categoryId)
        : null;
      if (owningCat) {
        const sub = owningCat.subcategories?.find((s: any) => s.name.toLowerCase() === subName);
        if (sub) data.subcategoryId = sub.id;
      } else {
        for (const cat of categories) {
          const sub = cat.subcategories?.find((s: any) => s.name.toLowerCase() === subName);
          if (sub) {
            data.subcategoryId = sub.id;
            if (!data.categoryId) data.categoryId = cat.id;
            if (!data.categoryName) data.categoryName = cat.name;
            break;
          }
        }
      }
    }
  }

  private formatFinancialData(
    intent: IntentType,
    data: any,
    ctx: Record<string, any>,
    categories: any[]
  ): string {
    const fmt = (n: number) => new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(Number(n) || 0);

    const findSubcategoryName = (subId: string | null | undefined): string | null => {
      if (!subId) return null;
      for (const cat of categories) {
        const sub = cat.subcategories?.find((s: any) => s.id === subId);
        if (sub) return sub.name;
      }
      return null;
    };

    if (intent === IntentType.QUERY_BALANCE) {
      const periodLabel = data.monthName || (data.period ? this.formatPeriod(data.period.year, data.period.month) : '');
      const hasData = (data.transactionsCount || 0) > 0;

      if (!hasData) {
        return this.buildNotFoundResponse(intent, this.periodFromData(data).year, this.periodFromData(data).month, {
          categoryName: ctx.categoryName,
          subcategoryName: ctx.subcategoryName,
        });
      }

      if (ctx.subcategoryName && ctx.categoryName) {
        return [
          `📊 *${capitalizeFirstLetter(ctx.subcategoryName)}* (${capitalizeFirstLetter(ctx.categoryName)}) — ${capitalizeFirstLetter(periodLabel)}`.trim(),
          `💸 Gastos: ${fmt(data.totalExpenses || 0)}`,
          `🔢 Movimientos: ${data.transactionsCount || 0}`,
        ].join('\n');
      }
      if (ctx.categoryName) {
        return [
          `📊 *${capitalizeFirstLetter(ctx.categoryName)}* — ${capitalizeFirstLetter(periodLabel)}`.trim(),
          `💸 Gastos: ${fmt(data.totalExpenses || 0)}`,
          `🔢 Movimientos: ${data.transactionsCount || 0}`,
        ].join('\n');
      }
      return [
        `📊 *Balance de ${capitalizeFirstLetter(data.monthName) || 'este mes'}*`,
        `💰 Ingresos: ${fmt(data.totalIncome || 0)}`,
        `💸 Gastos: ${fmt(data.totalExpenses || 0)}`,
        `📈 Balance: ${fmt(data.balance || 0)}`,
        `🔢 Movimientos: ${data.transactionsCount || 0}`,
      ].join('\n');
    }

    if (intent === IntentType.QUERY_EXPENSES) {
      const periodLabel = data.period ? this.formatPeriod(data.period.year, data.period.month) : 'el mes';
      const hasData = (data.expenses?.length || 0) > 0;

      if (!hasData) {
        return this.buildNotFoundResponse(intent, data.period?.year ?? new Date().getFullYear(), data.period?.month ?? new Date().getMonth(), {
          categoryName: ctx.categoryName,
          subcategoryName: ctx.subcategoryName,
        });
      }

      const list = (data.expenses || []).slice(0, 10).map((e: any) => {
        const sub = findSubcategoryName(e.subcategoryId);
        const label = sub || e.description || 'sin subcategoría';
        return `  - ${label}: ${fmt(e.amount)}`;
      }).join('\n');

      const titleScope = ctx.categoryName
        ? (ctx.subcategoryName ? `*${ctx.subcategoryName}* (*${ctx.categoryName}*)` : `*${ctx.categoryName}*`)
        : `de ${periodLabel}`;
      const parts = [
        `📋 *Gastos ${titleScope}*`,
        `Total: ${fmt(data.total || 0)}`,
        `Cantidad: ${data.count || 0}`,
      ];
      if (list) parts.push('', list);
      return parts.join('\n');
    }

    if (intent === IntentType.QUERY_INSIGHTS) {
      const summary = data.summary || {};
      const lines = [
        `🔍 *Insights (${data.period?.days || 30} días)*`,
        `💰 Ingresos: ${fmt(summary.totalIncome || 0)}`,
        `💸 Gastos: ${fmt(summary.totalExpenses || 0)}`,
        `📈 Balance: ${fmt(summary.balance || 0)}`,
      ];
      if (data.expensesByCategory && Object.keys(data.expensesByCategory).length > 0) {
        lines.push('', '*Por categoría:*');
        const sorted = Object.entries(data.expensesByCategory as Record<string, number>)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 5);
        for (const [catId, amount] of sorted) {
          const cat = categories.find(c => c.id === catId);
          lines.push(`  - ${cat?.name || 'Desconocida'}: ${fmt(amount)}`);
        }
      }
      return lines.join('\n');
    }

    return 'Información consultada.';
  }

  private periodFromData(data: any): { year: number; month: number } {
    if (data?.period?.year !== undefined && data?.period?.month !== undefined) {
      return { year: data.period.year, month: data.period.month };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }

  private monthName(monthIndex: number): string {
    const names = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return names[monthIndex] || '';
  }

  private formatPeriod(year: number, month: number): string {
    return `${this.monthName(month)} de ${year}`;
  }

  private resolveMonthFromText(text: string): { year: number; month: number } | null {
    if (!text) return null;
    const normalized = text.toLowerCase();

    const monthMap: Record<string, number> = {
      enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
      julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9,
      noviembre: 10, diciembre: 11,
    };

    for (const [name, idx] of Object.entries(monthMap)) {
      if (new RegExp(`\\b${name}\\b`).test(normalized)) {
        const yearMatch = /\b(20\d{2})\b/.exec(normalized);
        return { year: yearMatch ? Number(yearMatch[1]) : new Date().getFullYear(), month: idx };
      }
    }

    if (/\b(mes\s+pasado|mes\s+anterior|ultimo\s+mes|\u00faltimo\s+mes)\b/.test(normalized)) {
      const now = new Date();
      let m = now.getMonth() - 1, y = now.getFullYear();
      if (m < 0) { m = 11; y--; }
      return { year: y, month: m };
    }

    return null;
  }

  private isFuturePeriod(year: number, month: number): boolean {
    const now = new Date();
    if (year > now.getFullYear()) return true;
    if (year === now.getFullYear() && month > now.getMonth()) return true;
    return false;
  }

  private buildNotFoundResponse(intent: IntentType, year: number, month: number, scope?: { categoryName?: string; subcategoryName?: string }): string {
    const period = this.formatPeriod(year, month);
    if (scope?.subcategoryName && scope.categoryName) {
      return `📊 *${scope.subcategoryName}* (*${scope.categoryName}*) — *${period}* — no hay movimientos en esta subcategoría.`;
    }
    if (scope?.categoryName) {
      return `📊 *${scope.categoryName}* — *${period}* — no hay movimientos en esta categoría.`;
    }
    if (intent === IntentType.QUERY_EXPENSES) {
      return `📋 *Gastos de ${period}* — no hay gastos registrados este mes.`;
    }
    return `📅 *${period}* — no hay movimientos registrados este mes.`;
  }

  private validateCategoryAgainstUserText(text: string, data: Record<string, any>): { ok: boolean; error?: string } {
    if (!text || !data) return { ok: true };
    const normalizedText = text.toLowerCase();

    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordBoundaryMatch = (needle: string) => {
      const trimmed = needle.trim();
      if (!trimmed) return true;
      const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(trimmed)}([^\\p{L}\\p{N}]|$)`, 'iu');
      return pattern.test(normalizedText);
    };

    if (data.categoryName) {
      if (!wordBoundaryMatch(String(data.categoryName))) {
        if (!data.subcategoryName || !wordBoundaryMatch(String(data.subcategoryName))) {
          return {
            ok: false,
            error: `No encontré la categoría "${data.categoryName}" en tu mensaje. Revisa el nombre e intenta de nuevo.`,
          };
        }
      }
    }

    if (data.subcategoryName) {
      if (!wordBoundaryMatch(String(data.subcategoryName))) {
        return {
          ok: false,
          error: `No encontré la subcategoría "${data.subcategoryName}" en tu mensaje. Revisa el nombre e intenta de nuevo.`,
        };
      }
    }

    return { ok: true };
  }
}

function capitalizeFirstLetter(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
