import { BUCKETS } from "@/lib/types";

export default function MetodologiaPage() {
  return (
    <article className="prose-sm mx-auto max-w-2xl space-y-6 pt-8 text-[15px] leading-relaxed">
      <h1 className="font-serif text-4xl font-bold">Metodología</h1>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Qué clasificamos (y qué no)</h2>
        <p>
          Ubicamos <strong>medios</strong> en un espectro y analizamos <strong>artículos</strong>. Nunca
          clasificamos la orientación política de periodistas ni de personas: la Ley 21.719 trata las
          opiniones políticas como dato sensible. Las fichas de periodistas solo muestran firma, medio y
          artículos publicados.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">El espectro</h2>
        <p>Escala de −2 (izquierda) a +2 (derecha), agrupada en cinco tramos:</p>
        <ul className="flex flex-wrap gap-2">
          {BUCKETS.map((b) => (
            <li key={b.id} className="rounded px-2 py-1 text-xs font-semibold" style={{ background: b.color, color: b.text }}>
              {b.label}
            </li>
          ))}
        </ul>
        <p>Cada ubicación se apoya en señales que mostramos por separado, con su fuente:</p>
        <ol className="ml-5 list-decimal space-y-1">
          <li><strong>Propiedad del medio</strong> (dato público: grupo, familia, Estado, universidad, fundación).</li>
          <li><strong>Línea editorial declarada</strong> por el propio medio, cuando existe.</li>
          <li><strong>Análisis de IA agregado</strong> sobre el tono y encuadre de sus artículos analizados aquí.</li>
          <li><strong>Tu rating personal</strong>: si discrepas, puedes reubicar cualquier medio. Solo cambia tu vista.</li>
        </ol>
        <p>
          La ubicación inicial es una <em>estimación del equipo</em> abierta a revisión. Si un dato no se conoce,
          mostramos “sin dato” en vez de inventarlo. La barra de cobertura muestra qué proporción de los medios
          que cubren la noticia cae en cada tramo; si un lado no la cubre, lo marcamos como <em>punto ciego</em>.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Qué hace la IA</h2>
        <ol className="ml-5 list-decimal space-y-1">
          <li>Lee el artículo que pegas (título, firma, fecha y texto).</li>
          <li>Busca en la web la cobertura del mismo hecho en otros medios chilenos (±3 días).</li>
          <li>
            Por cada artículo detecta tono, encuadre, lenguaje con carga valorativa, si el título exagera lo que
            sostiene el cuerpo, y contrasta hasta 3 cifras con fuentes oficiales (INE, Banco Central, Dipres,
            BCN, CEAD, LeyChile).
          </li>
          <li>Redacta un título y un resumen neutral (máx. 120 palabras), coincidencias y diferencias.</li>
        </ol>
        <p>
          Todo hallazgo va con la <strong>cita textual</strong> que lo respalda y lenguaje prudente (“posible
          título engañoso”). La IA puede equivocarse: sugiere, el lector decide. Cada salida se valida contra un
          esquema JSON; si falla se reintenta una vez.
        </p>
        <p>
          Cada noticia se analiza una sola vez (caché por URL normalizada). No republicamos artículos: solo
          título, extracto de hasta 300 caracteres, análisis propio y enlace al original.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Tus datos</h2>
        <p>
          Guardados, ratings e historial (“mi dieta informativa”, opcional) son privados por diseño (Row Level
          Security) y puedes borrarlos desde tu cuenta.
        </p>
      </section>
    </article>
  );
}
