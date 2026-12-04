import express from 'express';
import { ensureDatabaseSchema } from '../db/bootstrap.ts';
import { isDatabaseConfigured } from '../db/index.ts';
import { authRouter } from './routes-auth.ts';
import { adminRouter } from './routes-admin.ts';
import { fieldRouter } from './routes-field.ts';

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Normalize Netlify Function invocation paths (/.netlify/functions/api/...) -> /api/...
  app.use((req, _res, next) => {
    if (req.url.startsWith('/.netlify/functions/api')) {
      const rest = req.url.slice('/.netlify/functions/api'.length);
      req.url = `/api${rest.startsWith('/') || rest === '' ? rest : `/${rest}`}`;
    }
    next();
  });

  // Optional CORS support when frontend calls a remote backend via VITE_API_BASE_URL
  const rawCors = process.env.CORS_ORIGIN?.trim();
  if (rawCors) {
    const allowedList = rawCors
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    app.use('/api', (req, res, next) => {
      const reqOrigin = req.headers.origin;
      if (allowedList.includes('*')) {
        res.header('Access-Control-Allow-Origin', '*');
      } else if (reqOrigin && allowedList.includes(reqOrigin)) {
        res.header('Access-Control-Allow-Origin', reqOrigin);
        res.header('Vary', 'Origin');
      }
      res.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Device-Id');
      if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
      }
      next();
    });
  }

  // Body parsers (15mb to accommodate compressed field camera visit photos)
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // Health & OpenAPI Documentation endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'RINGO Field Management API',
      databaseConfigured: isDatabaseConfigured(),
      time: new Date().toISOString(),
    });
  });

  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'RINGO Field Management API',
        version: '1.0.0',
        description: 'منظومة إدارة المروجين والمسح الميداني للمنافذ والتقارير',
      },
      paths: {
        '/api/auth/login': { post: { summary: 'تسجيل الدخول برقم الهاتف أو البريد وكلمة المرور' } },
        '/api/auth/me': { get: { summary: 'بيانات المستخدم الحالي والصلاحيات' } },
        '/api/auth/logout': { post: { summary: 'تسجيل الخروج وإلغاء الجلسة' } },
        '/api/attendance/me/today': { get: { summary: 'حالة الدوام والهدف اليومي للمروج' } },
        '/api/attendance/check-in': { post: { summary: 'إثبات الحضور المستقل' } },
        '/api/attendance/check-out': { post: { summary: 'إثبات المغادرة بعد تحقق الوقت ونسبة الإنجاز' } },
        '/api/outlets': { get: { summary: 'قائمة المنافذ المسموح بها وفق الصلاحية والملكية والتكليف' } },
        '/api/outlets/{id}': { get: { summary: 'تفاصيل المنفذ والتاريخ الكامل غير القابل للاستبدال' } },
        '/api/scans/initial': { post: { summary: 'تنفيذ المسح الأولي وإنشاء المنفذ بملكية المروج' } },
        '/api/scans/rescan': { post: { summary: 'تنفيذ إعادة المسح كسجل تاريخي مستقل' } },
        '/api/delegations': { get: { summary: 'قائمة تكليفات إعادة المسح' }, post: { summary: 'إنشاء تكليف إداري' } },
        '/api/reports/preview': { post: { summary: 'توليد التقارير الإحصائية والتفصيلية دون تكرار المنافذ' } },
      },
    });
  });

  // Guard DB-backed API routes when DATABASE_URL is not yet configured on Netlify
  // and auto-initialize tables on a fresh PostgreSQL database.
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || req.path === '/docs/openapi.json') {
      return next();
    }
    if (!isDatabaseConfigured()) {
      return res.status(503).json({
        error:
          'قاعدة البيانات غير مرتبطة بعد على Netlify. يرجى إضافة متغير DATABASE_URL (أو تفعيل Netlify DB) في إعدادات الموقع ثم إعادة النشر.',
      });
    }
    try {
      await ensureDatabaseSchema();
      return next();
    } catch (error) {
      console.error('Database schema bootstrap failed:', error);
      return res.status(503).json({
        error: 'تعذر الاتصال بقاعدة البيانات. تأكد من صحة رابط DATABASE_URL وإعدادات SSL.',
      });
    }
  });

  // Mount API routes
  app.use('/api/auth', authRouter);
  app.use('/api', adminRouter);
  app.use('/api', fieldRouter);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'المسار المطلوب غير موجود' });
  });

  return app;
}
