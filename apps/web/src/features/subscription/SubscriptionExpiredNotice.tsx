import { Link } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { useProfessionalTerms } from '@/features/auth/professionalTerms';

/**
 * O aviso do 403 dos editores (DEV-0102, DEV-0246), com o caminho para a tela de assinatura, no aviso de atenção do guia
 * (DEV-0213). A mensagem é a da API: a assinatura venceu ou o profissional tem mais alunos ou pacientes ativos que o plano permite.
 */
export function SubscriptionExpiredNotice({ message }: { message: string }) {
    const terms = useProfessionalTerms();
    return (
        <Alert tone="attention" role="alert">
            {message} O que já foi entregue continua com o {terms.one}.{' '}
            <Link className="font-semibold underline" to="/app/assinatura">
                Ver o plano e a assinatura
            </Link>
        </Alert>
    );
}
