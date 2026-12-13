import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { refineBetsWithGemini, type GeminiRefineInput } from './services/geminiAnalyzer.ts';
import { validateAndDiversifySelection } from './shared/selectionValidator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_EMAIL = (process.env.ALLOWED_USER_EMAIL || 'rubenmassuquetto1999@gmail.com').trim();

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
  projectId?: string;
};

if (!firebaseConfig?.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('Firebase não provisionado corretamente em firebase-applet-config.json.');
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

async function requireAuthorizedGoogleUser(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Autenticação Google obrigatória.',
    });
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return res.status(401).json({
      error: 'Token de autenticação ausente.',
    });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const provider = decoded.firebase?.sign_in_provider;
    if (provider && provider !== 'google.com') {
      return res.status(403).json({
        error: 'Acesso restrito exclusivamente ao login via Google.',
      });
    }

    if (decoded.email_verified !== true || decoded.email !== ALLOWED_EMAIL) {
      return res.status(403).json({
        error: `Acesso restrito. Somente o e-mail verificado ${ALLOWED_EMAIL} é autorizado.`,
      });
    }

    return next();
  } catch {
    return res.status(401).json({
      error: 'Token Google inválido ou expirado.',
    });
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  // Global search-engine indexing block on every response
  app.use((_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Protect all /api/* routes with Google Firebase ID token + exact email verification
  app.use('/api', requireAuthorizedGoogleUser);

  app.post('/api/refine-bets', async (req, res) => {
    const payload = req.body as GeminiRefineInput | undefined;

    if (
      !payload ||
      !Array.isArray(payload.candidates25) ||
      payload.candidates25.length === 0 ||
      typeof payload.quantity !== 'number' ||
      !Number.isFinite(payload.quantity) ||
      payload.quantity < 1 ||
      payload.quantity > 4
    ) {
      return res.status(400).json({
        error: 'Payload inválido para refinamento (quantity deve ser entre 1 e 4).',
        fallbackRequired: true,
      });
    }

    const safeQuantity = Math.min(4, Math.max(1, Math.floor(payload.quantity)));
    const safePool = payload.candidates25.slice(0, 50);
    const safeHistorical = Array.isArray(payload.historicalDrawsSet)
      ? payload.historicalDrawsSet.slice(0, 10000)
      : [];

    try {
      const result = await refineBetsWithGemini({
        ...payload,
        quantity: safeQuantity,
        candidates25: safePool,
        historicalDrawsSet: safeHistorical,
      });

      return res.json({
        source: result.acceptedFromAI > 0 ? 'Motor + IA Gemini' : 'Motor Estatístico Local',
        selectedIndices: result.selectedIndices,
        diagnostics: result.diagnostics,
        modelUsed: result.modelUsed,
        acceptedFromAI: result.acceptedFromAI,
        autoCompletedCount: result.autoCompletedCount,
        wasAutoAdjusted: result.wasAutoAdjusted,
        adjustmentNotice: result.adjustmentNotice,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'GEMINI_ERROR';
      const historicalSet = new Set<string>(safeHistorical);
      const localFallback = validateAndDiversifySelection({
        rawCandidateIndices: [],
        pool25: safePool,
        quantity: safeQuantity,
        historicalDrawsSet: historicalSet,
        penalidadeSobreposicao: payload.weights?.penalidadeSobreposicao ?? 14,
        maxCommonNumbers: 2,
      });

      if (localFallback.selectedIndices.length === safeQuantity) {
        return res.status(200).json({
          source: 'Motor Estatístico Local',
          selectedIndices: localFallback.selectedIndices,
          diagnostics: [
            `Fallback automático acionado no servidor (${message === 'GEMINI_API_KEY_MISSING' ? 'chave Gemini não configurada' : 'resposta IA indisponível ou inválida'}).`,
            `Seleção concluída via pool pré-filtrado de ${safePool.length} combinações respeitando histórico e faixa P15–P85.`,
            `Trava de diversidade aplicada: máximo de 2 dezenas em comum entre os ${safeQuantity} jogos.`,
          ],
          wasAutoAdjusted: true,
          adjustmentNotice: `Fallback local aplicado (${message}).`,
          fallbackReason: message,
        });
      }

      const status = message === 'GEMINI_API_KEY_MISSING' ? 503 : 502;
      return res.status(status).json({
        error: message,
        fallbackRequired: true,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
