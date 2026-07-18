# S10 Cutss — Web de reservas

Proyecto listo para abrir en Visual Studio Code y desplegar en Vercel.
Ya incluye la conexión a Supabase configurada dentro de `src/App.jsx`
(constantes `SUPABASE_URL` y `SUPABASE_ANON_KEY`).

## Ejecutar en tu ordenador

```
npm install
npm run dev
```

Abre el enlace que te dé la terminal (normalmente `http://localhost:5173`).

## Antes de usarlo, en Supabase

En el proyecto de Supabase, en **SQL Editor**, ejecuta (si no lo has hecho ya):

```sql
create table app_storage (
  key text primary key,
  value jsonb
);

alter table app_storage enable row level security;

create policy "Acceso público a app_storage"
on app_storage for all
using (true)
with check (true);
```

## Desplegar en Vercel

1. Sube esta carpeta a un repositorio de GitHub.
2. Entra en [vercel.com](https://vercel.com) → "Add New Project" → importa el repositorio.
3. Vercel detecta Vite automáticamente. Dale a "Deploy".
4. Listo — te da un enlace público gratis.

## Estructura del proyecto

```
s10-cutss/
├── index.html
├── package.json
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
└── src/
    ├── main.jsx      (punto de entrada)
    ├── App.jsx       (toda la web: reservas, admin, Supabase)
    └── index.css     (Tailwind)
```
