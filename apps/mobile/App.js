
import { useEffect, useState } from 'react';

import {
  SafeAreaView,
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TouchableOpacity
} from 'react-native';

import { realizarCheckin } from './src/services/checkinService';
import api from './src/services/api';

export default function App() {
  const [reservas, setReservas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [reservaProcessando, setReservaProcessando] = useState(null);

  async function handleCheckin(reservationId) {
    if (reservaProcessando !== null) return;

    setReservaProcessando(reservationId);

    try {
      const resultado = await realizarCheckin(reservationId);

      Alert.alert(
        'Check-in realizado',
        resultado.message
      );

    } catch (error) {
      Alert.alert(
        'Não foi possível realizar o check-in',
        error.response?.data?.error ||
        error.message ||
        'Erro desconhecido.'
      );

    } finally {
      setReservaProcessando(null);
    }
  }

  useEffect(() => {
    async function carregarReservas() {
      try {
        const response = await api.get('/reservations');

        setReservas(response.data);
        setErro('');

      } catch (error) {
        console.error(error);
        setErro('Não foi possível carregar as reservas.');

      } finally {
        setCarregando(false);
      }
    }

    carregarReservas();
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.titulo}>HotelHub</Text>
        <Text style={styles.subtitulo}>
          Minhas reservas
        </Text>
      </View>

      {carregando ? (
        <ActivityIndicator
          size="large"
          color="#176B87"
        />
      ) : erro ? (
        <Text style={styles.erro}>{erro}</Text>
      ) : (
        <FlatList
          data={reservas}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.lista}
          ListEmptyComponent={
            <Text>Nenhuma reserva encontrada.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.nome}>
                {item.guest_name}
              </Text>

              <Text>
                Quarto: {item.room_number}
              </Text>

              <Text>
                Status: {item.status}
              </Text>

              <TouchableOpacity
                style={[
                  styles.botaoCheckin,
                  (
                    reservaProcessando !== null ||
                    item.status !== 'confirmed'
                  ) && styles.botaoDesabilitado
                ]}
                onPress={() => handleCheckin(item.id)}
                disabled={
                  reservaProcessando !== null ||
                  item.status !== 'confirmed'
                }
              >
                <Text style={styles.textoBotao}>
                  {reservaProcessando === item.id
                    ? 'Processando...'
                    : 'Realizar check-in'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F6FA'
  },

  header: {
    backgroundColor: '#176B87',
    paddingTop: 45,
    paddingBottom: 24,
    alignItems: 'center'
  },

  titulo: {
    fontSize: 30,
    fontWeight: 'bold',
    color: '#FFFFFF'
  },

  subtitulo: {
    fontSize: 15,
    color: '#B6E3F5',
    marginTop: 5
  },

  lista: {
    padding: 20
  },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    marginBottom: 15,
    borderLeftWidth: 5,
    borderLeftColor: '#176B87',
    elevation: 3
  },

  nome: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#03465C',
    marginBottom: 10
  },

  botaoCheckin: {
    backgroundColor: '#176B87',
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 15
  },

  botaoDesabilitado: {
    backgroundColor: '#94A3B8',
    opacity: 0.6
  },

  textoBotao: {
    color: '#FFFFFF',
    fontWeight: 'bold'
  },

  erro: {
    color: '#DC2626',
    padding: 20,
    textAlign: 'center'
  }
});
