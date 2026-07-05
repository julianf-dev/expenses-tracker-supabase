import { Injectable, Logger } from '@nestjs/common';
import { IntentType, ChannelResponse, ResponseStatus } from '../../common/types';

@Injectable()
export class QuotaManager {
  private readonly logger = new Logger(QuotaManager.name);
  private consecutiveErrors = 0;
  private lastErrorTime = 0;
  private readonly ERROR_THRESHOLD = 3;
  private readonly COOLDOWN_MS = 5 * 60 * 1000;

  isQuotaExceeded(): boolean {
    if (this.consecutiveErrors >= this.ERROR_THRESHOLD) {
      if (Date.now() - this.lastErrorTime < this.COOLDOWN_MS) {
        return true;
      }
      this.consecutiveErrors = 0;
    }
    return false;
  }

  recordError(): void {
    this.consecutiveErrors++;
    this.lastErrorTime = Date.now();
    this.logger.warn(`AI quota error #${this.consecutiveErrors}`);
  }

  recordSuccess(): void {
    this.consecutiveErrors = 0;
  }

  buildOutOfScopeResponse(): ChannelResponse {
    return {
      text: [
        'Eso está fuera del alcance. Puedo ayudarte con:',
        '- Registrar gasto o ingreso',
        '- Consultar saldo o gastos',
        '- Ver categorías',
        '- Revisar insights',
        '- Definir presupuesto',
      ].join('\n'),
      status: ResponseStatus.SUCCESS,
      data: { intent: IntentType.OUT_OF_SCOPE },
    };
  }

  buildGeneralChatResponse(text: string): ChannelResponse {
    const t = text.toLowerCase().trim();
    let response = '¿En qué te ayudo con tus finanzas?';
    if (/gracias|thanks/.test(t)) response = '¡De nada! ¿Necesitas algo más?';
    else if (/^(hola|buen[oa]s?|saludos|hi|hello|qué tal)/.test(t)) response = '¡Hola! ¿En qué te ayudo con tus finanzas?';
    else if (/adios|chao|bye|nos vemos/.test(t)) response = '¡Hasta pronto!';

    return { text: response, status: ResponseStatus.SUCCESS, data: { intent: IntentType.GENERAL_CHAT } };
  }
}
