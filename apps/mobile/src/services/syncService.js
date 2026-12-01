
import NetInfo from '@react-native-community/netinfo';
import api from './api';
import { AppState } from 'react-native';

import {
    buscarOperacoesPendentes,
    marcarSincronizada,
    marcarConflito
} from '../database/database';

let sincronizando = false;

export async function sincronizarOperacoes() {

    if (sincronizando) return;

    // Bloquear chamadas simultâneas imediatamente
    sincronizando = true;

    try {

        const rede = await NetInfo.fetch();

        if (
            rede.isConnected === false ||
            rede.isInternetReachable === false
        ) {
            console.log('Sem conexão. Sincronização adiada.');
            return;
        }

        const operacoes = await buscarOperacoesPendentes();

        if (operacoes.length === 0) return;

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

                // Tratar conflitos de sobreposição
                if (status === 409) {

                    await marcarConflito(operacao.id);

                    console.log(
                        'Operação marcada como conflito:',
                        operacao.id,
                        error.response?.data?.error
                    );

                    continue;
                }

                // Tratar indisponibilidade do servidor
                if (
                    error.code === 'ECONNABORTED' ||
                    error.code === 'ETIMEDOUT' ||
                    error.code === 'ERR_NETWORK'
                ) {
                    console.log(
                        'Servidor indisponível. Sincronização adiada.'
                    );

                    break;
                }

                console.error(
                    'Falha na sincronização:',
                    error.message
                );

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

    const INTERVALO = 20000;

    // Monitorar alterações de conectividade
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {

        if (
            state.isConnected &&
            state.isInternetReachable !== false
        ) {
            sincronizarOperacoes();
        }

    });

    // Sincronizar ao retornar ao aplicativo
    const subscriptionAppState = AppState.addEventListener(
        'change',
        estado => {

            if (estado === 'active') {
                sincronizarOperacoes();
            }

        }
    );

    // Tentativa periódica de sincronização
    const intervalo = setInterval(() => {

        if (AppState.currentState === 'active') {
            sincronizarOperacoes();
        }

    }, INTERVALO);

    // Limpar monitoramento
    return () => {

        unsubscribeNetInfo();
        subscriptionAppState.remove();
        clearInterval(intervalo);

    };
}
