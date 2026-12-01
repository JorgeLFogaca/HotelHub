
import * as SecureStore from 'expo-secure-store';
import api from './api';

function identificadorChave(reservationId) {
    return `hotelhub_key_${reservationId}`;
}

// Buscar chave armazenada localmente
export async function buscarChaveDigital(reservationId) {
    const resultado = await SecureStore.getItemAsync(
        identificadorChave(reservationId)
    );

    if (!resultado) {
        return null;
    }

    return JSON.parse(resultado);
}

// Gerar e armazenar chave digital
export async function gerarChaveDigital(reservationId) {
    const chaveExistente = await buscarChaveDigital(
        reservationId
    );

    // Evitar gerar outra chave desnecessariamente
    if (
        chaveExistente &&
        new Date(chaveExistente.expiresAt) > new Date()
    ) {
        return chaveExistente;
    }

    const response = await api.post(
        `/reservations/${reservationId}/digital-key`
    );

    const { key, expiresAt } = response.data;

    if (!key || !expiresAt) {
        throw new Error('Chave digital inválida');
    }

    const chaveDigital = {
        reservationId,
        key,
        expiresAt
    };

    await SecureStore.setItemAsync(
        identificadorChave(reservationId),
        JSON.stringify(chaveDigital)
    );

    return chaveDigital;
}

// Validar chave digital pelo servidor
export async function validarChaveDigital(reservationId) {
    const chaveDigital = await buscarChaveDigital(
        reservationId
    );

    if (!chaveDigital) {
        throw new Error('Nenhuma chave digital encontrada');
    }

    if (new Date(chaveDigital.expiresAt) <= new Date()) {
        throw new Error('A chave digital está expirada');
    }

    const response = await api.post(
        '/reservations/digital-key/validate',
        {
            key: chaveDigital.key
        }
    );

    return response.data;
}

// Remover chave armazenada no celular
export async function removerChaveDigital(reservationId) {
    await SecureStore.deleteItemAsync(
        identificadorChave(reservationId)
    );
}
