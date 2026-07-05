import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { SupabaseService } from '../../modules/supabase/supabase.service';

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(private supabase: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('No token provided');
    }

    const token = authHeader.split('Bearer ')[1];

    try {
      const { data: { user }, error } = await this.supabase.client.auth.getUser(token);
      if (error || !user) throw new UnauthorizedException('Invalid token');
      request.user = { uid: user.id, ...user };
      return true;
    } catch (error) {
      throw new UnauthorizedException('Invalid token');
    }
  }
}
