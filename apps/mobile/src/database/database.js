
import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';

let databasePromise = null;

async function getDatabase() {
    if (!databasePromise) {
        databasePromise = SQLite.openDatabaseAsync(
            'hotelhub.db'
        );
    }

    return databasePromise;
}

export async function inicializarBanco() {
    const db = await getDatabase();

    await db.execAsync(`
        CREATE TABLE IF NOT EXISTS reservas_cache (
            id INTEGER PRIMARY KEY NOT NULL,
            guest_name TEXT NOT NULL,
            room_number INTEGER NOT NULL,
            check_in TEXT NOT NULL,
            check_out TEXT NOT NULL,
            status TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS operacoes_pendentes (
            id TEXT PRIMARY KEY NOT NULL,
            tipo TEXT NOT NULL,
            payload TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL
        );
    `);

    console.log('SQLite inicializado com sucesso!');
}

// Armazenar reservas para consulta offline
export async function salvarReservas(reservas) {
    const db = await getDatabase();

    await db.withExclusiveTransactionAsync(async tx => {
        await tx.runAsync('DELETE FROM reservas_cache');

        for (const reserva of reservas) {
            await tx.runAsync(
                `INSERT INTO reservas_cache
                    (id, guest_name, room_number,
                     check_in, check_out, status)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    reserva.id,
                    reserva.guest_name,
                    reserva.room_number,
                    String(reserva.check_in).slice(0, 10),
                    String(reserva.check_out).slice(0, 10),
                    reserva.status
                ]
            );
        }
    });
}

// Consultar reservas sem internet
export async function buscarReservasLocais() {
    const db = await getDatabase();

    return db.getAllAsync(
        'SELECT * FROM reservas_cache ORDER BY id'
    );
}

// Registrar uma operação local
export async function adicionarOperacao(tipo, payload) {
    const db = await getDatabase();
    const id = Crypto.randomUUID();

    await db.runAsync(
        `INSERT INTO operacoes_pendentes
            (id, tipo, payload, status, created_at)
         VALUES (?, ?, ?, 'pending', ?)`,
        [
            id,
            tipo,
            JSON.stringify(payload),
            new Date().toISOString()
        ]
    );

    return id;
}

// Buscar operações que precisam ser sincronizadas
export async function buscarOperacoesPendentes() {
    const db = await getDatabase();

    return db.getAllAsync(
        `SELECT *
         FROM operacoes_pendentes
         WHERE status = 'pending'
         ORDER BY created_at`
    );
}

// Marcar operação como sincronizada
export async function marcarSincronizada(id) {
    const db = await getDatabase();

    await db.runAsync(
        `UPDATE operacoes_pendentes
         SET status = 'synced'
         WHERE id = ?`,
        [id]
    );
}
