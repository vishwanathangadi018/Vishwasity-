import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../db/index.ts';
import { adminRoles, profiles } from '../db/schema.ts';
import { ensureSeeded, getOrCreateUser } from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../server/auth.ts';

export interface AuthedRequest extends Request {
  user?: {
    id: string;
    uid?: string | null;
    email: string;
    scope: 'student' | 'admin';
  };
  firebaseUser?: DecodedIdToken;
}

export interface AdminAuthedRequest extends Request {
  admin?: {
    id: string;
    email: string;
    full_name: string;
    role: string;
  };
}

export function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

export async function verifyFirebaseBearer(token: string): Promise<DecodedIdToken | null> {
  if (token.split('.').length !== 3) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded.email) {
      await getOrCreateUser(decoded.uid, decoded.email.toLowerCase());
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function requireStudent(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureSeeded();
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    let profileRow: typeof profiles.$inferSelect | undefined;
    let scope: 'student' | 'admin' = 'student';

    const fbDecoded = await verifyFirebaseBearer(token);
    if (fbDecoded) {
      req.firebaseUser = fbDecoded;
      const byUid = await db.select().from(profiles).where(eq(profiles.uid, fbDecoded.uid)).limit(1);
      profileRow = byUid[0];
      if (!profileRow && fbDecoded.email) {
        const byEmail = await db
          .select()
          .from(profiles)
          .where(eq(profiles.email, fbDecoded.email.toLowerCase()))
          .limit(1);
        if (byEmail[0]) {
          const updated = await db
            .update(profiles)
            .set({ uid: fbDecoded.uid, emailVerified: Boolean(fbDecoded.email_verified), updatedAt: new Date() })
            .where(eq(profiles.id, byEmail[0].id))
            .returning();
          profileRow = updated[0];
        }
      }
    } else {
      const payload = verifySessionToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Authentication required. Please sign in.' });
        return;
      }
      scope = payload.scope;
      const byId = await db.select().from(profiles).where(eq(profiles.id, payload.sub)).limit(1);
      profileRow = byId[0];
    }

    if (!profileRow) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    if (!profileRow.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
      return;
    }
    if (profileRow.approvalStatus === 'rejected') {
      res.status(403).json({ error: 'Your registration was not approved.' });
      return;
    }
    if (profileRow.approvalStatus !== 'approved') {
      res.status(403).json({ error: 'Your account is pending administrator approval.' });
      return;
    }

    req.user = { id: profileRow.id, uid: profileRow.uid, email: profileRow.email, scope };
    next();
  } catch (error) {
    console.error('Error in requireStudent middleware:', error);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

export async function requireAdmin(req: AdminAuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureSeeded();
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }

    let profileId: string | null = null;
    const fbDecoded = await verifyFirebaseBearer(token);
    if (fbDecoded) {
      const byUid = await db.select().from(profiles).where(eq(profiles.uid, fbDecoded.uid)).limit(1);
      if (byUid[0]) {
        profileId = byUid[0].id;
      } else if (fbDecoded.email) {
        const byEmail = await db
          .select()
          .from(profiles)
          .where(eq(profiles.email, fbDecoded.email.toLowerCase()))
          .limit(1);
        if (byEmail[0]) {
          await db
            .update(profiles)
            .set({ uid: fbDecoded.uid, updatedAt: new Date() })
            .where(eq(profiles.id, byEmail[0].id));
          profileId = byEmail[0].id;
        }
      }
    } else {
      const payload = verifySessionToken(token);
      if (!payload || payload.scope !== 'admin') {
        res.status(401).json({ error: 'Administrator authentication required.' });
        return;
      }
      profileId = payload.sub;
    }

    if (!profileId) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }

    const rows = await db
      .select({
        id: profiles.id,
        email: profiles.email,
        fullName: profiles.fullName,
        isActive: profiles.isActive,
        role: adminRoles.role,
      })
      .from(profiles)
      .innerJoin(adminRoles, eq(adminRoles.userId, profiles.id))
      .where(eq(profiles.id, profileId))
      .limit(1);

    const row = rows[0];
    if (!row || !row.isActive) {
      res.status(403).json({ error: 'Administrator access revoked or inactive.' });
      return;
    }

    req.admin = { id: row.id, email: row.email, full_name: row.fullName, role: row.role };
    next();
  } catch (error) {
    console.error('Error in requireAdmin middleware:', error);
    res.status(500).json({ error: 'Administrator verification failed.' });
  }
}
