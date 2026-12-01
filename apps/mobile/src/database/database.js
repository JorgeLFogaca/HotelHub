
import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';

let databasePromise = null;
let filaBanco = Promise.resolve();

// Inicializar uma única conexão
async function getDatabase() {
    if (!databasePromise) {
        databasePromise = (async () => {
            const db = await SQLite.openDatabaseAsync(
                'hotelhub.db'
            );

            await db.execAsync(`
                PRAGMA journal_mode = WAL;
                PRAGMA busy_timeout = 5000;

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

            return db;
        })().catch(error => {
            databasePromise = null;
            throw error;
        });
    }

    return databasePromise;
}

// Executar operações sequencialmente
function executarNoBanco(operacao) {
    const resultado = filaBanco.then(async () => {
        const db = await getDatabase();
        return operacao(db);
    });

    filaBanco = resultado.catch(() => {});

    return resultado;
}

// Inicializar banco
export async function inicializarBanco() {
    await getDatabase();
}

// Atualizar cache das reservas
export async function salvarReservas(reservas) {
    return executarNoBanco(async db => {
        await db.withTransactionAsync(async () => {

            await db.runAsync(
                'DELETE FROM reservas_cache'
            );

            for (const reserva of reservas) {
                await db.runAsync(
                    `INSERT INTO reservas_cache (
                        id,
                        guest_name,
                        room_number,
                        check_in,
                        check_out,
                        status
                    ) VALUES (?, ?, ?, ?, ?, ?)`,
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
    });
}

// Buscar reservas locais
export async function buscarReservasLocais() {
    return executarNoBanco(db =>
        db.getAllAsync(
            'SELECT * FROM reservas_cache ORDER BY id'
        )
    );
}

// Registrar operação offline
export async function adicionarOperacao(tipo, payload) {
    const id = Crypto.randomUUID();

    await executarNoBanco(db =>
        db.runAsync(
            `INSERT INTO operacoes_pendentes (
                id,
                tipo,
                payload,
                status,
                created_at
            ) VALUES (?, ?, ?, ?, ?)`,
            [
                id,
                tipo,
                JSON.stringify(payload),
                'pending',
                new Date().toISOString()
            ]
        )
    );

    return id;
}

// Buscar operações pendentes
export async function buscarOperacoesPendentes() {
    return executarNoBanco(db =>
        db.getAllAsync(`
            SELECT *
            FROM operacoes_pendentes
            WHERE status = 'pending'
            ORDER BY created_at
        `)
    );
}

// Marcar operação sincronizada
export async function marcarSincronizada(id) {
    return executarNoBanco(db =>
        db.runAsync(
            `UPDATE operacoes_pendentes
             SET status = 'synced'
             WHERE id = ?`,
            [id]
        )
    );
}

// Marcar operação conflitante
export async function marcarConflito(id) {
    return executarNoBanco(db =>
        db.runAsync(
            `UPDATE operacoes_pendentes
             SET status = 'conflict'
             WHERE id = ?`,
            [id]
        )
    );
}
