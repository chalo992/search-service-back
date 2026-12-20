/**
 * Asigna el rol de una cuenta directamente en la base de datos.
 * Los administradores NO se pueden crear desde la app: solo con este script
 * (o editando el campo `role` de la colección `accounts` en MongoDB).
 *
 * Uso:   npm run set-role -- <email> <admin|user>
 * Ej.:   npm run set-role -- chalo@gmail.com admin
 *
 * La persona tiene que haber iniciado sesión al menos una vez en la app
 * (así su cuenta ya existe en la base).
 */
const mongoose = require('mongoose');

async function main() {
  const [email, role] = process.argv.slice(2);
  if (!email || !['admin', 'user'].includes(role)) {
    console.error('Uso: npm run set-role -- <email> <admin|user>');
    process.exit(1);
  }
  if (!process.env.MONGODB_URI) {
    console.error('Falta MONGODB_URI (se lee del archivo .env)');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const accounts = mongoose.connection.collection('accounts');
  const escaped = email.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = { email: { $regex: `^${escaped}$`, $options: 'i' } };

  const matches = await accounts
    .find(filter)
    .project({ email: 1, name: 1, role: 1 })
    .toArray();
  if (matches.length === 0) {
    console.error(
      `No hay ninguna cuenta con el email ${email}. ¿Inició sesión al menos una vez?`,
    );
    const sample = await accounts
      .find({})
      .project({ email: 1, name: 1, role: 1 })
      .limit(20)
      .toArray();
    console.error('Cuentas existentes:');
    sample.forEach((a) =>
      console.error(
        `  - ${a.email ?? '(sin email)'} · ${a.name ?? ''} · ${a.role ?? 'user'}`,
      ),
    );
    process.exitCode = 1;
  } else {
    await accounts.updateMany(filter, { $set: { role } });
    matches.forEach((a) =>
      console.log(
        `✔ ${a.email} (${a.name ?? 'sin nombre'}): ${a.role ?? 'user'} → ${role}`,
      ),
    );
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
