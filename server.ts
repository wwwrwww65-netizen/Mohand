import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authRouter } from './src/server/routes-auth.ts';
import { adminRouter } from './src/server/routes-admin.ts';
import { fieldRouter } from './src/server/routes-field.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Optional CORS support when frontend is hosted on Netlify and API runs separately
  const allowedOrigin = process.env.CORS_ORIGIN?.trim();
  if (allowedOrigin) {
    app.use('/api', (req, res, next) => {
      res.header('Access-Control-Allow-Origin', allowedOrigin);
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
    res.json({ status: 'ok', service: 'RINGO Field Management API', time: new Date().toISOString() });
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

  // Mount API routes
  app.use('/api/auth', authRouter);
  app.use('/api', adminRouter);
  app.use('/api', fieldRouter);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'المسار المطلوب غير موجود' });
  });

  if (!isProd) {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RINGO Field Management server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RINGO server:', err);
  process.exit(1);
});
