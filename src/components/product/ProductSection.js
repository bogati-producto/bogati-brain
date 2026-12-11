"use client";
import RecipeWorkspace from '../RecipeWorkspace';
import MaterialsWorkspace from './MaterialsWorkspace';
import DevelopmentWorkspace from './DevelopmentWorkspace';
import '../sections.css';
const tabs=[['materials','Materia Prima'],['recipes','Recetas'],['development','Desarrollo de Producto'],['reports','Reportería']];
export default function ProductSection({section,setSection}){
 if(section==='materials')return <MaterialsWorkspace/>;
 if(section==='development'&&process.env.NODE_ENV==='development')return <DevelopmentWorkspace/>;
 if(['recipes','packs','development'].includes(section))return <RecipeWorkspace key={section} initialView={section==='packs'?'packs':'recipes'} development={section==='development'} embedded/>;
 return <section className="product-section"><header className="section-header"><h1>{tabs.find(([id])=>id===section)?.[1]||'Packs'}</h1></header>
 {['materials','recipes','packs'].includes(section)?<><div className="product-tools"><button onClick={()=>setSection(section==='packs'?'recipes':'packs')}>{section==='packs'?'Volver a Recetas':'Administrar packs'}</button></div><RecipeWorkspace key={section} initialView={section} embedded/></>:<div className="section-pending"><h2>{section==='development'?'Desarrollo de Producto':'Reportería'}</h2><p>Esta sección está pendiente de implementación.</p><p>{section==='development'?'Aquí se organizarán los experimentos, la preparación paso a paso y la revisión de nuevos productos.':'Aquí se consultarán los productos activos y las comparaciones de costos, ganancias y márgenes.'}</p><button onClick={()=>setSection('recipes')}>Consultar las recetas existentes</button></div>}
 </section>;
}
