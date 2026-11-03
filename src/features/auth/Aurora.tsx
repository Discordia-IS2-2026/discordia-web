import { cx } from '../../ui/cx';

/** Fondo de las pantallas de bienvenida: tres manchas de color que derivan lento. */
export function Aurora({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx('pointer-events-none absolute inset-0 opacity-55 blur-[70px]', className)}
    >
      <span className="absolute -top-48 -left-32 h-[34rem] w-[34rem] animate-drift rounded-full bg-aurora-1" />
      <span className="absolute -right-40 -bottom-56 h-[34rem] w-[34rem] animate-drift rounded-full bg-aurora-2 [animation-delay:-6s] [animation-duration:22s]" />
      <span className="absolute top-[40%] left-[45%] h-[22rem] w-[22rem] animate-drift rounded-full bg-aurora-3 opacity-60 [animation-delay:-12s] [animation-duration:26s]" />
    </div>
  );
}
