import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SupabaseService } from './supabase.service';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private http = inject(HttpClient);
  private supabase = inject(SupabaseService);
  private apiUrl = environment.apiUrl;

  async sendMessage(message: string): Promise<{ answer: string }> {
    const user = this.supabase.currentUser;
    if (!user) {
      throw new Error('No hay sesión activa. Inicia sesión de nuevo.');
    }

    const token = (await this.supabase.client.auth.getSession()).data.session?.access_token;
    if (!token) {
      throw new Error('No se pudo obtener el token de sesión.');
    }

    try {
      const response = await firstValueFrom(
        this.http.post<{ answer: string }>(
          `${this.apiUrl}/chat/message`,
          { message },
          {
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          }
        )
      );
      return response;
    } catch (error: any) {
      if (error.status === 0) {
        throw new Error('No se puede conectar al servidor. Asegúrate de que el backend esté corriendo en el puerto 3000.');
      }
      throw error;
    }
  }
}
