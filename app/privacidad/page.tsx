import Link from "next/link";
import { PERSONAL_DATA, PRIVACY_CONTACT, PRIVACY_UPDATED, PROCESSORS } from "@/lib/privacy";

export const metadata = { title: "Privacidad · Verificador Ateniense" };

export default function PrivacidadPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-6 pt-8 text-[15px] leading-relaxed">
      <header className="space-y-1">
        <h1 className="font-serif text-4xl font-bold">Privacidad</h1>
        <p className="text-sm text-muted-foreground">Última actualización: {PRIVACY_UPDATED}</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">En corto</h2>
        <ul className="ml-5 list-disc space-y-1">
          <li>Puedes usar la app sin cuenta. Para guardar noticias basta un email o una sesión de prueba.</li>
          <li>No clasificamos políticamente a personas ni inferimos tu orientación política (Ley 21.719).</li>
          <li>No vendemos datos, no usamos publicidad ni rastreadores de terceros.</li>
          <li>Puedes descargar o eliminar todos tus datos desde <Link href="/cuenta" className="underline">Mi cuenta</Link>.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Qué datos guardamos</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs uppercase text-muted-foreground">
              <tr><th className="py-2 pr-3">Dato</th><th className="py-2 pr-3">Para qué</th><th className="py-2 pr-3">Cuánto tiempo</th><th className="py-2">Quién lo ve</th></tr>
            </thead>
            <tbody className="divide-y">
              {PERSONAL_DATA.map((d) => (
                <tr key={d.dato}>
                  <td className="py-2 pr-3 font-medium">{d.dato}</td>
                  <td className="py-2 pr-3">{d.finalidad}</td>
                  <td className="py-2 pr-3">{d.conservacion}</td>
                  <td className="py-2">{d.quien}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">
          Las noticias analizadas, los medios y las firmas de periodistas son información pública y profesional;
          de los periodistas solo mostramos firma, medio y artículos publicados.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Base legal</h2>
        <p>
          Tratamos tus datos para prestarte el servicio que pides al crear una cuenta. El historial de lectura
          se basa en tu consentimiento explícito: está desactivado por defecto y puedes retirarlo en cualquier
          momento. El hash de IP se usa por interés legítimo en proteger el servicio frente a abusos.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Proveedores y transferencia internacional</h2>
        <ul className="ml-5 list-disc space-y-1">
          {PROCESSORS.map((p) => (
            <li key={p.nombre}><strong>{p.nombre}</strong>: {p.rol}. Ubicación: {p.ubicacion}.</li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Tus datos se almacenan fuera de Chile con estos proveedores, que actúan como encargados del
          tratamiento.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Tus derechos</h2>
        <p>Acceso, rectificación, supresión, oposición, portabilidad y bloqueo. En la práctica:</p>
        <ul className="ml-5 list-disc space-y-1">
          <li><strong>Acceso y portabilidad:</strong> “Descargar mis datos” en Mi cuenta entrega un archivo JSON.</li>
          <li><strong>Supresión:</strong> “Eliminar mi cuenta” borra tu cuenta y todos sus datos de inmediato.</li>
          <li><strong>Oposición al historial:</strong> desactívalo y bórralo cuando quieras.</li>
          <li>Para cualquier otra solicitud escribe a <a href={`mailto:${PRIVACY_CONTACT}`} className="underline">{PRIVACY_CONTACT}</a>.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-serif text-2xl font-semibold">Seguridad</h2>
        <p>
          Cada usuario solo puede leer sus propios datos (Row Level Security en la base de datos, probado de
          forma automática). Los secretos del servicio nunca llegan al navegador. Ver{" "}
          <Link href="/metodologia" className="underline">metodología</Link>.
        </p>
      </section>
    </article>
  );
}
