# Organización de la aplicación

- Cerebro: `src/app/page.js`, componentes BrainGraph, SearchBar y NodeSidebar; API `/api/chat`.
- Producto: `src/components/product/ProductSection.js`. Reutiliza RecipeWorkspace para Materia Prima, Recetas y Packs; API `/api/recipes` y SQLite local. Desarrollo y Reportería son pantallas pendientes, no funciones implementadas.
- Horeca: `src/components/horeca/HorecaSection.js` presenta el cotizador de `apps/cotizador-horeca` desde una ruta autenticada de Brain. El servidor independiente conserva su catálogo, cálculos e historial.

## Desarrollo local

`npm run dev` inicia Next con Webpack en el puerto 3000 y Horeca en 4173. Detener con Ctrl+C. Cerrar servidores anteriores antes de iniciar para evitar conflictos de puertos.

## Publicación

Horeca conserva su despliegue independiente. Configurar `HORECA_URL` en Brain y el mismo `HORECA_BRIDGE_SECRET` privado en ambos proyectos. La interfaz se sirve desde Brain y las solicitudes al cotizador se validan con el permiso de la cuenta. En modo Básico se habilita la operación comercial. El modo Editar añade **Configuración → Cotizador Horeca**.

La edición compartida de Producto sigue pendiente de almacenamiento persistente. Esta reorganización no cambia permisos ni habilita edición en Vercel.
