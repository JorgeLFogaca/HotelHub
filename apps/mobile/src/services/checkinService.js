
import * as Location from 'expo-location';
import api from './api';

export async function realizarCheckin(reservationId) {
    const { status } =
        await Location.requestForegroundPermissionsAsync();

    if (status !== 'granted') {
        throw new Error(
            'Permissão de localização não concedida.'
        );
    }

    const location =
        await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High
        });

    const { latitude, longitude, accuracy } =
        location.coords;

    const response = await api.post(
        `/reservations/${reservationId}/check-in`,
        {
            latitude,
            longitude,
            accuracy
        }
    );

    return response.data;
}
