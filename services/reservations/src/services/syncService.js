
const crypto = require('crypto');
const pool = require('../database/connection');

function criarErro(message, status) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function sincronizarReserva(operationId, data) {
    const {
        guest_name,
        room_number,
        check_in,
        check_out
    } = data || {};

    // Validar identificador da operação
    if (
        typeof operationId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operationId)
    ) {
        throw criarErro('ID da operação inválido', 400);
    }

    // Validar dados da reserva
    if (
        typeof guest_name !== 'string' ||
        !guest_name.trim() ||
        !Number.isSafeInteger(room_number) ||
        room_number <= 0 ||
        typeof check_in !== 'string' ||
        typeof check_out !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(check_in) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(check_out) ||
        !Number.isFinite(Date.parse(check_in)) ||
        !Number.isFinite(Date.parse(check_out)) ||
        check_out <= check_in
    ) {
        throw criarErro('Dados da reserva inválidos', 400);
    }

    const dados = {
        guest_name: guest_name.trim(),
        room_number,
        check_in,
        check_out
    };

    const requestHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(dados))
        .digest('hex');

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Tentar registrar a operação
        const insertOperation = await client.query(
            `INSERT INTO idempotency_keys
                (operation_id, operation_type, request_hash)
             VALUES ($1, $2, $3)
             ON CONFLICT (operation_id) DO NOTHING
             RETURNING operation_id`,
            [
                operationId,
                'reservation.create',
                requestHash
            ]
        );

        // Operação já conhecida
        if (insertOperation.rows.length === 0) {
            const existing = await client.query(
                `SELECT *
                 FROM idempotency_keys
                 WHERE operation_id = $1
                 FOR UPDATE`,
                [operationId]
            );

            const previous = existing.rows[0];

            if (!previous) {
                throw criarErro(
                    'Operação indisponível para sincronização',
                    409
                );
            }

            if (
                previous.request_hash !== requestHash ||
                previous.operation_type !== 'reservation.create'
            ) {
                throw criarErro(
                    'ID de operação reutilizado com dados diferentes',
                    409
                );
            }

            if (previous.status !== 'completed') {
                throw criarErro(
                    'Operação ainda em processamento',
                    409
                );
            }

            await client.query('COMMIT');

            return {
                reservation: previous.response_body,
                statusCode: previous.response_status,
                duplicate: true
            };
        }

        // Criar a reserva na mesma transação
        const result = await client.query(
            `INSERT INTO reservations
                (guest_name, room_number, check_in, check_out)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [
                dados.guest_name,
                dados.room_number,
                dados.check_in,
                dados.check_out
            ]
        );

        const reservation = result.rows[0];

        // Armazenar a resposta da operação
        await client.query(
            `UPDATE idempotency_keys
             SET status = 'completed',
                 response_status = 201,
                 response_body = $2::jsonb,
                 completed_at = NOW()
             WHERE operation_id = $1`,
            [
                operationId,
                JSON.stringify(reservation)
            ]
        );

        await client.query('COMMIT');

        return {
            reservation,
            statusCode: 201,
            duplicate: false
        };

    } catch (error) {
        await client.query('ROLLBACK');

        if (error.code === '23P01') {
            throw criarErro(
                'Quarto indisponível para o período solicitado',
                409
            );
        }

        throw error;

    } finally {
        client.release();
    }
}

module.exports = {
    sincronizarReserva
};
