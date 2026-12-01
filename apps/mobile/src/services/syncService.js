
import NetInfo from '@react-native-community/netinfo';
import api from './api';
import { AppState } from 'react-native';

import {
    buscarOperacoesPendentes,
    marcarSincronizada
} from '../database/database';

let sincronizando = false;

export async function sincronizarOperacoes() {
    if (sincronizando) return;

    const rede = await NetInfo.fetch();

    if (
        rede.isConnected === false ||
        rede.isInternetReachable === false
    ) {
        console.log('Sem conexão. Sincronização adiada.');
        return;
    }

    sincronizando = true;

    try {
        const operacoes = await buscarOperacoesPendentes();

        console.log(
            'Operações pendentes:',
            operacoes.length
        );

        for (const operacao of operacoes) {
            try {
                if (operacao.tipo !== 'reservation.create') {
                    console.log(
                        'Tipo de operação não suportado:',
                        operacao.tipo
                    );
                    continue;
                }

                const payload = JSON.parse(operacao.payload);

                const response = await api.post(
                    '/reservations/sync',
                    {
                        operationId: operacao.id,
                        reservation: payload
                    }
                );

                await marcarSincronizada(operacao.id);

                console.log(
                    'Operação sincronizada:',
                    operacao.id,
                    response.data.duplicate
                        ? '(já processada)'
                        : '(nova reserva)'
                );

            } catch (error) {
                const status = error.response?.status;

                if (status === 409) {
                    console.log(
                        'Conflito na sincronização:',
                        operacao.id,
                        error.response?.data?.error
                    );

                    // Não reenvia continuamente uma operação conflitante
                    // até que o operador resolva o problema.
                    // Vamos registrar o conflito na próxima etapa.
                    break;
                }

                console.error(
                    'Falha na sincronização:',
                    error.message
                );

                // Mantém a operação pendente para nova tentativa.
                break;
            }
        }

    } catch (error) {
        console.error(
            'Erro ao sincronizar operações:',
            error.message
        );
    } finally {
        sincronizando = false;
    }
}


export function monitorarConexao() {
    const INTERVALO = 20000; // 20 segundos

    // Sincronizar ao detectar conectividade
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {
        if (
            state.isConnected &&
            state.isInternetReachable !== false
        ) {
            sincronizarOperacoes();
        }
    });

    // Sincronizar quando o aplicativo voltar ao primeiro plano
    const subscriptionAppState = AppState.addEventListener(
        'change',
        estado => {
            if (estado === 'active') {
                sincronizarOperacoes();
            }
        }
    );

    // Tentar novamente periodicamente enquanto o app estiver aberto
    const intervalo = setInterval(() => {
        if (AppState.currentState === 'active') {
            sincronizarOperacoes();
        }
    }, INTERVALO);

    // Limpar os listeners quando o componente desmontar
    return () => {
        unsubscribeNetInfo();
        subscriptionAppState.remove();
        clearInterval(intervalo);
    };
}

