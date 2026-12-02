import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const app = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminAuth = getAuth(app);

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export async function verifyBearerToken(token: string): Promise<DecodedIdToken> {
  return adminAuth.verifyIdToken(token);
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Email belum terverifikasi. Silakan verifikasi email Anda terlebih dahulu.' });
      return;
    }
    req.user = decoded;
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Sesi tidak valid atau kedaluwarsa. Silakan masuk kembali.' });
  }
};

export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  await requireAuth(req, res, () => {
    const email = req.user?.email?.toLowerCase();
    if (email !== 'tbs.takut.bgt.loh@gmail.com') {
      res.status(403).json({ error: 'Akses khusus administrator BelajarKuy.' });
      return;
    }
    next();
  });
};
