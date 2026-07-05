import { Injectable } from '@angular/core';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { BehaviorSubject, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private _client: SupabaseClient;
  private _currentUser: User | null = null;
  private userSubject = new BehaviorSubject<User | null>(null);
  user$: Observable<User | null> = this.userSubject.asObservable();

  constructor() {
    this._client = createClient(environment.supabase.url, environment.supabase.anonKey);

    this._client.auth.onAuthStateChange((event, session) => {
      const user = session?.user ?? null;
      this._currentUser = user;
      this.userSubject.next(user);
    });
  }

  get client(): SupabaseClient {
    return this._client;
  }

  get currentUserId(): string | null {
    return this._currentUser?.id ?? null;
  }

  get currentUser(): User | null {
    return this._currentUser;
  }
}
