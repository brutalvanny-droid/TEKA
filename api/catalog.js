import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  let stage = 'CONFIG_ABSENTE';

  try {
    const url =
      process.env.DATABASE_URL?.trim() ||
      process.env.POSTGRES_URL?.trim();

    if (!url) {
      throw new Error();
    }

    stage = 'CONFIG_INVALIDE';

    const sql = neon(url);

    stage = 'REQUETE';

    const rows = await sql`
      SELECT id, name, price
      FROM public.demo_products
      WHERE published IS TRUE
      ORDER BY id
    `;

    return res.status(200).json(rows);

  } catch (err) {
    const code =
      err?.code ||
      err?.sourceError?.cause?.code ||
      err?.cause?.code;

    const reason = ({
      '42P01': 'TABLE_ABSENTE',
      '42703': 'COLONNE_ABSENTE',
      '42501': 'DROITS',
      '28P01': 'AUTH',
      '3D000': 'BASE_ABSENTE',
      'ENOTFOUND': 'DNS',
      'ETIMEDOUT': 'DELAI'
    })[code] || stage;

    console.error(
      'TEKA_CATALOG',
      reason,
      /^[A-Z0-9]{5}$/.test(code) ? code : '-'
    );

    return res.status(503).json({
      error: 'Catalogue indisponible'
    });
  }
}
