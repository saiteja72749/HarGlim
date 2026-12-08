import http from 'node:http';
const authorId = 'a'.repeat(24);
const bookId = 'b'.repeat(24);
const book = { _id: bookId, title: 'Fixture Book', slug: 'fixture-book', author: { _id: authorId, name: 'Fixture Author', email: 'ROLE_ONLY_BOOK_FIXTURE' }, category: { _id: 'c'.repeat(24), name: 'Fiction', slug: 'fiction' }, price: 200, stock: 10, reservedStock: 0, format: 'paperback', description: 'Fixture description', status: 'published' };
const orderId = 'd'.repeat(24);
const roles = { 'fixture-admin': 'admin', 'fixture-reader': 'reader', 'fixture-author': 'author' };
const out = (data, pagination) => ({ success: true, data, ...(pagination ? { pagination } : {}) });
const onePage = { page: 1, pages: 1, total: 0, limit: 100 };
http.createServer((req, res) => {
  const { pathname: path, searchParams } = new URL(req.url, 'http://127.0.0.1');
  const role = roles[req.headers.authorization?.replace('Bearer ', '')];
  const user = { _id: authorId, role, isActive: true, name: 'Audit ' + role, email: role + '@example.invalid' };
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization,content-type,idempotency-key,cache-control,pragma',
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Cache-Control': 'private, no-store',
  };
  const send = (status, payload) => { res.writeHead(status, headers); res.end(JSON.stringify(payload)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
  if (req.method !== 'GET') return send(405, {});
  if (path === '/fixture-ready') return send(200, { fixture: true });
  const needsAdmin = path.startsWith('/api/admin');
  const protectedRead = needsAdmin || /\/me(?:\/|$)|^\/api\/users\//.test(path);
  if (protectedRead && !role) return send(401, { success: false });
  if (needsAdmin && role !== 'admin') return send(403, { success: false });
  if (path === '/api/users/me/context') return send(200, out({ user, capabilities: { canAdminister: role === 'admin', canPublish: role === 'author', canAccessAuthorDashboard: role === 'author' } }));
  if (path === '/api/users/me') return send(200, out(user));
  if (path === '/api/content' || path === '/api/admin/content') return send(200, out({ homeTitle: 'Fixture publisher', secretField: 'CMS_ROLE_ONLY_FIXTURE', adminProfileImage: 'CMS_ADMIN_IMAGE_FIXTURE', seo: { title: 'Harglim audit fixture' }, siteSettings: { siteContent: { backendOnly: 'CMS_SETTINGS_ROLE_ONLY_FIXTURE' } } }));
  if (path === '/api/books/fixture-book' || path === '/api/books/' + bookId) return send(200, out(book));
  if (/^\/api\/books\/[^/]+$/.test(path)) return send(404, { success: false });
  if (path === '/api/authors/' + authorId) return send(200, out({ _id: authorId, name: 'Fixture Author', bio: 'Public profile', email: 'ROLE_ONLY_AUTHOR_FIXTURE' }));
  if (/^\/api\/authors\/[a-f0-9]{24}$/.test(path)) return send(404, { success: false });
  if (path === '/api/admin/dashboard') return send(200, out({ recentOrders: [], recentAuthorApplications: [], operationalCounts: {} }));
  if (path === '/api/orders/' + orderId && role === 'reader') return send(200, out({ _id: orderId, orderNumber: 'AUDIT-ORDER', isPaid: true, items: [] }));
  if (path === '/api/authors/me/books/' + bookId || path === '/api/admin/books/' + bookId) return send(200, out(book));
  if (path === '/api/books' || path === '/api/admin/books' || path.endsWith('/books')) return send(200, out([book], { ...onePage, total: 1 }));
  if (path === '/api/authors') return send(200, out([{ _id: authorId, name: 'Fixture Author' }], { ...onePage, total: 1 }));
  if (path === '/api/authors/me/payment-details') return send(200, out({ accountNumberMasked: '****1122' }));
  if (path === '/api/stats/public') return send(200, out({ authorsCount: 12 }));
  if (path === '/api/publishing-terms' || path.endsWith('/publishing-terms')) return send(200, out({ enforcementEnabled: false, requiresAcceptance: false }));
  if (path === '/api/users/' + authorId + '/stats') return send(200, out({ totalOrders: 1, wishlistCount: 0, libraryCount: 0 }));
  if (path === '/api/users/' + authorId + '/orders') {
    const page = Number(searchParams.get('page') || 1);
    const limit = Number(searchParams.get('limit') || 20);
    const orders = page === 1 ? [{ _id: orderId, orderNumber: 'AUDIT-ORDER', isPaid: true, items: [] }] : [];
    return send(200, out(orders, { page, limit, pages: 1, total: 1 }));
  }
  if (path === '/health/ready') return send(200, { status: 'READY' });
  return send(200, out([], onePage));
}).listen(3766, '127.0.0.1', () => console.log('Request-audit fixture backend on 3766'));
