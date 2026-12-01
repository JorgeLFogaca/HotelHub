
const express = require('express');
const router = express.Router();

const reservationController = require('../controllers/reservationController');

// Reservas
router.post('/', reservationController.createReservation);
router.get('/', reservationController.getAllReservations);

// Sincronização Offline-First
router.post('/sync', reservationController.syncReservation);

// Validação de chave digital
router.post(
    '/digital-key/validate',
    reservationController.verifyDigitalKey
);

// Consultar reserva por ID
router.get('/:id', reservationController.getReservationById);

// Alterar status
router.patch(
    '/:id/status',
    reservationController.updateReservationStatus
);

// Check-in por geolocalização
router.post(
    '/:id/check-in',
    reservationController.checkin
);

// Gerar chave digital
router.post(
    '/:id/digital-key',
    reservationController.createDigitalKey
);

module.exports = router;
