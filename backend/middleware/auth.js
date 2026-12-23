const jwt = require('jsonwebtoken');
const prisma = require('../database/prisma');

/** Token -> { userId, role, rtRw, isVerified } dari database, atau null. Peran di dalam token tidak dipercaya. */
async function userFromToken(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
  const user = await prisma.user.findUnique({
    where: { id: decoded.userId }, select: { id: true, role: true, rtRw: true, isVerified: true },
  });
  return user && { userId: user.id, role: user.role, rtRw: user.rtRw, isVerified: user.isVerified };
}

const belumDiverifikasi = (user) => user.role === 'warga' && !user.isVerified;

const authenticate = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'No token provided' });
    const user = await userFromToken(token);
    if (!user) return res.status(401).json({ error: 'Invalid token' });
    if (belumDiverifikasi(user)) {
      return res.status(403).json({ error: 'Akun Anda belum diverifikasi oleh Admin RT/RW.', requiresVerification: true });
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

const requireRole = (roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
};

module.exports = { authenticate, requireRole, userFromToken, belumDiverifikasi };

