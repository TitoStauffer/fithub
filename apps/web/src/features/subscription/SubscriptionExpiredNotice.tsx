import { Link } from 'react-router';

import { Alert } from '@/components/ui/alert';

/** O aviso de renovação, com o caminho para a tela de assinatura (DEV-0102), no aviso de atenção do guia (DEV-0213). */
export function SubscriptionExpiredNotice() {
    return (
        <Alert tone="attention" role="alert">
            Sua assinatura venceu: criar, editar e publicar fica bloqueado até você assinar. O que já foi
            entregue continua com o cliente.{' '}
            <Link className="font-semibold underline" to="/app/assinatura">
                Renovar a assinatura
            </Link>
        </Alert>
    );
}
