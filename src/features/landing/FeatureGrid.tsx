import type { IconName } from '../../ui/Icon';
import { FeatureCard } from './FeatureCard';

const FEATURES: { icon: IconName; title: string; description: string }[] = [
  {
    icon: 'hash',
    title: 'Servidores y canales',
    description: 'Armá un espacio para tu grupo y ordenalo en canales y categorías.',
  },
  {
    icon: 'message',
    title: 'Chat en tiempo real',
    description: 'Mensajes, menciones y reacciones al instante, también por mensaje directo.',
  },
  {
    icon: 'volume',
    title: 'Canales de voz',
    description: 'Entrá a hablar con un clic, prendé la cámara o compartí tu pantalla.',
  },
  {
    icon: 'shield',
    title: 'Moderación',
    description: 'Roles, permisos por canal, reportes y baneos para cuidar tu comunidad.',
  },
];

export function FeatureGrid() {
  return (
    <section aria-labelledby="features-title" className="mx-auto w-full max-w-6xl px-4 pb-20">
      <h2 className="sr-only" id="features-title">
        Qué podés hacer en Discordia
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((feature, index) => (
          <FeatureCard index={index} key={feature.title} {...feature} />
        ))}
      </ul>
    </section>
  );
}
