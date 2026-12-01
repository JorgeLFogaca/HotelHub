
import { useEffect, useState, useRef } from 'react';

import { socket } from './src/services/socket';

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

import {
  gerarChaveDigital,
  buscarChaveDigital,
  validarChaveDigital
} from './src/services/digitalKeyService';

import {
  inicializarBanco,
  salvarReservas,
  buscarReservasLocais
} from './src/database/database';

import {
  sincronizarOperacoes,
  monitorarConexao
} from './src/services/syncService';

import ReservationForm from './src/components/reservationForm';

import { realizarCheckin } from './src/services/checkinService';
import api from './src/services/api';

export default function App() {

  const [reservas, setReservas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState('');

  const [reservaProcessando, setReservaProcessando] = useState(null);
  const [chaveProcessando, setChaveProcessando] = useState(null);

  const atualizandoReservas = useRef(false);
  const atualizacaoPendente = useRef(false);

  const processando =
    reservaProcessando !== null ||
    chaveProcessando !== null;

  // ==========================================
  // CHECK-IN POR GEOLOCALIZAÇÃO
  // ==========================================

  async function handleCheckin(reservationId) {

    if (processando) return;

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

  // ==========================================
  // GERAR CHAVE DIGITAL
  // ==========================================

  async function handleGerarChave(reservationId) {

    if (processando) return;

    setChaveProcessando(reservationId);

    try {

      const chave = await gerarChaveDigital(reservationId);

      Alert.alert(
        'Chave digital disponível',
        'Chave armazenada no dispositivo.\n\n' +
        `Validade: ${new Date(chave.expiresAt).toLocaleString('pt-BR')}`
      );

    } catch (error) {

      Alert.alert(
        'Erro ao gerar chave digital',
        error.response?.data?.error ||
        error.message ||
        'Erro desconhecido.'
      );

    } finally {

      setChaveProcessando(null);

    }
  }

  // ==========================================
  // CONSULTAR CHAVE DIGITAL LOCAL
  // ==========================================

  async function handleConsultarChave(reservationId) {

    if (processando) return;

    setChaveProcessando(reservationId);

    try {

      const chave = await buscarChaveDigital(reservationId);

      if (!chave) {

        Alert.alert(
          'Chave indisponível',
          'Nenhuma chave digital armazenada para esta reserva.'
        );

        return;
      }

      const expirada =
        new Date(chave.expiresAt) <= new Date();

      Alert.alert(
        'Chave digital armazenada',
        `Reserva: ${reservationId}\n\n` +
        `Validade: ${new Date(chave.expiresAt).toLocaleString('pt-BR')}\n\n` +
        `Status local: ${expirada ? 'Expirada' : 'Dentro do prazo'}\n\n` +
        'Armazenamento: SecureStore'
      );

    } catch (error) {

      Alert.alert(
        'Erro ao consultar chave',
        error.message
      );

    } finally {

      setChaveProcessando(null);

    }
  }

  // ==========================================
  // VALIDAR CHAVE DIGITAL
  // ==========================================

  async function handleValidarChave(reservationId) {

    if (processando) return;

    setChaveProcessando(reservationId);

    try {

      const resultado = await validarChaveDigital(reservationId);

      if (resultado.valid) {

        Alert.alert(
          'Acesso autorizado',
          `Acesso simulado ao quarto ${resultado.roomNumber}.`
        );

      } else {

        Alert.alert(
          'Acesso negado',
          'Chave digital inválida, expirada ou revogada.'
        );

      }

    } catch (error) {

      if (
        error.code === 'ECONNABORTED' ||
        error.code === 'ETIMEDOUT' ||
        error.code === 'ERR_NETWORK'
      ) {

        Alert.alert(
          'Servidor indisponível',
          'Não foi possível validar a chave digital. ' +
          'Verifique a conexão com o servidor.'
        );

      } else {

        Alert.alert(
          'Não foi possível validar a chave',
          error.response?.data?.error ||
          error.message
        );

      }

    } finally {

      setChaveProcessando(null);

    }
  }

  // ==========================================
  // CARREGAR RESERVAS E CACHE LOCAL
  // ==========================================

  async function carregarReservas() {

    // Impedir atualizações simultâneas
    if (atualizandoReservas.current) {

      atualizacaoPendente.current = true;
      return;

    }

    atualizandoReservas.current = true;

    try {

      do {

        atualizacaoPendente.current = false;

        let locais = [];
        let cacheDisponivel = false;

        // Carregar reservas armazenadas no SQLite
        try {

          await inicializarBanco();

          locais = await buscarReservasLocais();
          cacheDisponivel = true;

          setReservas(locais);
          setErro('');

        } catch (error) {

          console.error(
            'Erro ao consultar cache SQLite:',
            error.message
          );

        } finally {

          setCarregando(false);

        }

        // Buscar reservas atualizadas no servidor
        try {

          const response = await api.get('/reservations');

          // Atualizar a interface independentemente do cache
          setReservas(response.data);
          setErro('');

          console.log(
            'Reservas recebidas da API:',
            response.data.length
          );

          // Atualizar o cache local separadamente
          try {

            await salvarReservas(response.data);

            console.log('Cache SQLite atualizado!');

          } catch (error) {

            console.error(
              'Erro ao atualizar cache:',
              error.message
            );

          }

        } catch (error) {

          console.log(
            'API indisponível:',
            error.message
          );

          if (!cacheDisponivel) {

            setErro(
              'Servidor indisponível e erro ao acessar os dados locais.'
            );

          } else if (locais.length === 0) {

            setErro(
              'Sem conexão e sem reservas armazenadas.'
            );

          } else {

            console.log(
              'Utilizando reservas armazenadas no SQLite.'
            );

          }

        }

      } while (atualizacaoPendente.current);

    } catch (error) {

      console.error(
        'Erro ao carregar reservas:',
        error.message
      );

      setErro('Erro ao carregar reservas.');

    } finally {

      atualizandoReservas.current = false;
      setCarregando(false);
      setAtualizando(false);

    }
  }

  // ==========================================
  // CARREGAMENTO INICIAL
  // ==========================================

  useEffect(() => {

    carregarReservas();

  }, []);

  // ==========================================
  // SOCKET.IO — ATUALIZAÇÃO EM TEMPO REAL
  // ==========================================

  useEffect(() => {

    function aoConectar() {

      console.log(
        'Mobile conectado ao Live Service:',
        socket.id
      );

      carregarReservas();

    }

    function aoReceberEvento(evento) {

      console.log(
        'Evento recebido no Mobile:',
        evento
      );

      carregarReservas();

    }

    function aoOcorrerErro(error) {

      console.log(
        'Erro Socket.IO:',
        error.message
      );

    }

    function aoDesconectar(motivo) {

      console.log(
        'Socket.IO desconectado:',
        motivo
      );

    }

    // Registrar eventos
    socket.on('connect', aoConectar);
    socket.on('reservationEvent', aoReceberEvento);
    socket.on('connect_error', aoOcorrerErro);
    socket.on('disconnect', aoDesconectar);

    // Conectar ao Live Service
    if (!socket.connected) {

      socket.connect();

    } else {

      aoConectar();

    }

    // Remover listeners ao desmontar o componente
    return () => {

      socket.off('connect', aoConectar);
      socket.off('reservationEvent', aoReceberEvento);
      socket.off('connect_error', aoOcorrerErro);
      socket.off('disconnect', aoDesconectar);

      socket.disconnect();

    };

  }, []);

  // ==========================================
  // SINCRONIZAÇÃO AUTOMÁTICA
  // ==========================================

  useEffect(() => {

    let cancelarMonitoramento;
    let desmontado = false;

    async function iniciarSincronizacao() {

      try {

        await inicializarBanco();

        if (desmontado) return;

        cancelarMonitoramento = monitorarConexao();

        await sincronizarOperacoes();

        if (!desmontado) {

          await carregarReservas();

        }

      } catch (error) {

        console.error(
          'Erro ao iniciar sincronização:',
          error.message
        );

      }
    }

    iniciarSincronizacao();

    return () => {

      desmontado = true;
      cancelarMonitoramento?.();

    };

  }, []);

  // ==========================================
  // ATUALIZAÇÃO MANUAL
  // ==========================================

  async function handleAtualizarReservas() {

    setAtualizando(true);

    try {

      await sincronizarOperacoes();
      await carregarReservas();

    } catch (error) {

      console.error(
        'Erro ao atualizar reservas:',
        error.message
      );

      setAtualizando(false);

    }
  }

  // ==========================================
  // INTERFACE
  // ==========================================

  return (

    <SafeAreaView style={styles.container}>

      <View style={styles.header}>

        <Text style={styles.titulo}>
          HotelHub
        </Text>

        <Text style={styles.subtitulo}>
          Minhas reservas
        </Text>

      </View>

      {carregando ? (

        <ActivityIndicator
          size="large"
          color="#176B87"
          style={styles.carregamento}
        />

      ) : (

        <FlatList

          data={reservas}

          keyExtractor={item => String(item.id)}

          contentContainerStyle={styles.lista}

          refreshing={atualizando}

          onRefresh={handleAtualizarReservas}

          ListHeaderComponent={

            <View>

              <ReservationForm />

              {erro ? (

                <Text style={styles.erro}>
                  {erro}
                </Text>

              ) : null}

              <Text style={styles.tituloSecao}>
                Reservas cadastradas
              </Text>

            </View>

          }

          ListEmptyComponent={

            <Text style={styles.listaVazia}>
              Nenhuma reserva encontrada.
            </Text>

          }

          renderItem={({ item }) => (

            <View style={styles.card}>

              <Text style={styles.nome}>
                {item.guest_name}
              </Text>

              <Text style={styles.informacao}>
                Quarto: {item.room_number}
              </Text>

              <Text style={styles.informacao}>
                Status: {item.status}
              </Text>

              {/* BOTÃO DE CHECK-IN */}

              <TouchableOpacity

                style={[
                  styles.botaoCheckin,
                  (
                    processando ||
                    item.status !== 'confirmed'
                  ) && styles.botaoDesabilitado
                ]}

                onPress={() => handleCheckin(item.id)}

                disabled={
                  processando ||
                  item.status !== 'confirmed'
                }

              >

                <Text style={styles.textoBotao}>

                  {reservaProcessando === item.id
                    ? 'Processando...'
                    : 'Realizar check-in'}

                </Text>

              </TouchableOpacity>

              {/* SEÇÃO DE CHAVE DIGITAL */}

              <View style={styles.divisor} />

              <Text style={styles.tituloChave}>
                Chave digital
              </Text>

              {/* GERAR CHAVE DIGITAL */}

              <TouchableOpacity

                style={[
                  styles.botaoChave,
                  (
                    processando ||
                    item.status !== 'confirmed'
                  ) && styles.botaoDesabilitado
                ]}

                onPress={() => handleGerarChave(item.id)}

                disabled={
                  processando ||
                  item.status !== 'confirmed'
                }

              >

                <Text style={styles.textoBotao}>
                  Gerar chave digital
                </Text>

              </TouchableOpacity>

              {/* CONSULTAR CHAVE DIGITAL */}

              <TouchableOpacity

                style={[
                  styles.botaoConsultar,
                  processando && styles.botaoDesabilitado
                ]}

                onPress={() => handleConsultarChave(item.id)}

                disabled={processando}

              >

                <Text style={styles.textoBotao}>
                  Consultar chave
                </Text>

              </TouchableOpacity>

              {/* SIMULAR ACESSO AO QUARTO */}

              <TouchableOpacity

                style={[
                  styles.botaoAcesso,
                  (
                    processando ||
                    item.status !== 'confirmed'
                  ) && styles.botaoDesabilitado
                ]}

                onPress={() => handleValidarChave(item.id)}

                disabled={
                  processando ||
                  item.status !== 'confirmed'
                }

              >

                <Text style={styles.textoBotao}>
                  Simular acesso ao quarto
                </Text>

              </TouchableOpacity>

              {chaveProcessando === item.id && (

                <ActivityIndicator
                  size="small"
                  color="#176B87"
                  style={styles.indicadorChave}
                />

              )}

            </View>

          )}

        />

      )}

    </SafeAreaView>

  );
}

// ==========================================
// ESTILOS
// ==========================================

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

  tituloSecao: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#03465C',
    marginBottom: 15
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

  informacao: {
    fontSize: 14,
    color: '#475569',
    marginBottom: 5
  },

  botaoCheckin: {
    backgroundColor: '#176B87',
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 15
  },

  divisor: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 18
  },

  tituloChave: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#03465C',
    marginBottom: 5
  },

  botaoChave: {
    backgroundColor: '#176B87',
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8
  },

  botaoConsultar: {
    backgroundColor: '#475569',
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8
  },

  botaoAcesso: {
    backgroundColor: '#15803D',
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8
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
    padding: 15,
    textAlign: 'center'
  },

  listaVazia: {
    color: '#64748B',
    textAlign: 'center',
    padding: 20
  },

  carregamento: {
    marginTop: 30
  },

  indicadorChave: {
    marginTop: 12
  }

});
