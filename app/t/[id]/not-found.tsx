import { Message } from '@/components/ui/message';

export default function CardNotFound() {
  return (
    <main className="grid min-h-dvh place-items-center">
      <Message title="This card is not shared any more" actions={[{ label: 'Get my taste card', href: '/' }]}>
        The person who made it may have stopped sharing it.
      </Message>
    </main>
  );
}
