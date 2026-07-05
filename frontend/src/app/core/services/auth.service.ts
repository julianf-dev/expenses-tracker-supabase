import { Injectable, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, fromEvent, merge, Subscription } from 'rxjs';
import { SupabaseService } from './supabase.service';
import { User } from '@supabase/supabase-js';

@Injectable({ providedIn: 'root' })
export class AuthService {
  user$: Observable<User | null>;
  currentUser: User | null = null;

  private logoutTimer: Subscription | null = null;
  private readonly INACTIVITY_LIMIT_MS = 15 * 60 * 1000;
  private timeoutId: any;

  constructor(
    private supabase: SupabaseService,
    private router: Router,
    private ngZone: NgZone
  ) {
    this.user$ = this.supabase.user$;

    this.user$.subscribe(u => {
      this.currentUser = u;
      if (u) {
        this.startAutoLogoutTimer();
      } else {
        this.stopAutoLogoutTimer();
      }
    });
  }

  private startAutoLogoutTimer() {
    this.stopAutoLogoutTimer();
    const events = ['mousemove', 'click', 'keypress', 'scroll', 'touchstart'];
    const eventStreams = events.map(ev => fromEvent(document, ev));
    const allEvents$ = merge(...eventStreams);

    this.logoutTimer = allEvents$.subscribe(() => {
      this.resetTimer();
    });
    this.resetTimer();
  }

  private stopAutoLogoutTimer() {
    if (this.logoutTimer) {
      this.logoutTimer.unsubscribe();
      this.logoutTimer = null;
    }
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
    }
  }

  private resetTimer() {
    if (this.timeoutId) clearTimeout(this.timeoutId);
    this.timeoutId = setTimeout(() => {
      this.ngZone.run(() => {
        console.log('Session expired due to inactivity');
        this.logout();
      });
    }, this.INACTIVITY_LIMIT_MS);
  }

  async login(email: string, password: string): Promise<void> {
    const { error } = await this.supabase.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.router.navigate(['/app/dashboard']);
  }

  async register(email: string, password: string, name: string): Promise<void> {
    const { error } = await this.supabase.client.auth.signUp({
      email,
      password,
      options: { data: { display_name: name } },
    });
    if (error) throw error;
    this.router.navigate(['/app/dashboard']);
  }

  async resetPassword(email: string): Promise<void> {
    const { error } = await this.supabase.client.auth.resetPasswordForEmail(email);
    if (error) throw error;
  }

  async logout(): Promise<void> {
    await this.supabase.client.auth.signOut();
    this.router.navigate(['/login']);
  }

  isLoggedIn(): boolean {
    return !!this.supabase.currentUser;
  }
}
