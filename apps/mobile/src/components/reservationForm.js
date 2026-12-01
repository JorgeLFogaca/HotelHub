
import { useState } from 'react';

import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    Alert,
    StyleSheet,
    Platform
} from 'react-native';

import DateTimePicker, {
    DateTimePickerAndroid
} from '@react-native-community/datetimepicker';

import { adicionarOperacao } from '../database/database';
import { sincronizarOperacoes } from '../services/syncService';

function inicioDoDia(data = new Date()) {
    return new Date(
        data.getFullYear(),
        data.getMonth(),
        data.getDate()
    );
}

function formatarISO(data) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, '0');
    const dia = String(data.getDate()).padStart(2, '0');

    return `${ano}-${mes}-${dia}`;
}

function converterData(valor) {
    if (!valor) return null;

    const [ano, mes, dia] = valor.split('-').map(Number);

    return new Date(ano, mes - 1, dia);
}

function formatarExibicao(valor) {
    if (!valor) return 'Selecionar data';

    const [ano, mes, dia] = valor.split('-');

    return `${dia}/${mes}/${ano}`;
}

export default function ReservationForm({ onSuccess }) {
    const [form, setForm] = useState({
        guest_name: '',
        room_number: '',
        check_in: '',
        check_out: ''
    });

    const [salvando, setSalvando] = useState(false);
    const [calendarioIOS, setCalendarioIOS] = useState(null);

    function alterar(campo, valor) {
        if (
            campo === 'guest_name' &&
            valor !== '' &&
            !/^[\p{L}\s]+$/u.test(valor)
        ) {
            return;
        }

        setForm(prev => ({
            ...prev,
            [campo]: valor
        }));
    }

    function dataMinima(campo) {
        const hoje = inicioDoDia();

        if (campo === 'check_out' && form.check_in) {
            const entrada = converterData(form.check_in);

            const proximoDia = new Date(entrada);
            proximoDia.setDate(proximoDia.getDate() + 1);

            return proximoDia > hoje ? proximoDia : hoje;
        }

        return hoje;
    }

    function selecionarData(campo, data) {
        if (!data) return;

        if (inicioDoDia(data) < dataMinima(campo)) {
            return;
        }

        const valor = formatarISO(data);

        setForm(prev => {
            const atualizado = {
                ...prev,
                [campo]: valor
            };

            if (
                campo === 'check_in' &&
                prev.check_out &&
                prev.check_out <= valor
            ) {
                atualizado.check_out = '';
            }

            return atualizado;
        });
    }

    function abrirCalendario(campo) {
        const minimo = dataMinima(campo);

        const atual = form[campo]
            ? converterData(form[campo])
            : minimo;

        const valorInicial = atual >= minimo ? atual : minimo;

        if (Platform.OS === 'android') {
            DateTimePickerAndroid.open({
                value: valorInicial,
                mode: 'date',
                display: 'calendar',
                minimumDate: minimo,
                onChange: (event, data) => {
                    if (event.type === 'set' && data) {
                        selecionarData(campo, data);
                    }
                }
            });

            return;
        }

        setCalendarioIOS(
            calendarioIOS === campo ? null : campo
        );
    }

    function renderizarCampoData(campo, titulo) {
        const aberto = calendarioIOS === campo;

        return (
            <View style={styles.campoData}>
                <Text style={styles.label}>{titulo}</Text>

                <TouchableOpacity
                    style={styles.botaoData}
                    onPress={() => abrirCalendario(campo)}
                    accessibilityRole="button"
                    accessibilityLabel={`Selecionar ${titulo}`}
                >
                    <Text
                        style={[
                            styles.textoData,
                            !form[campo] && styles.placeholderData
                        ]}
                    >
                        {formatarExibicao(form[campo])}
                    </Text>

                    <Text style={styles.iconeCalendario}>▦</Text>
                </TouchableOpacity>

                {Platform.OS === 'ios' && aberto && (
                    <View style={styles.calendarioIOS}>
                        <DateTimePicker
                            value={
                                converterData(form[campo]) ||
                                dataMinima(campo)
                            }
                            mode="date"
                            display="inline"
                            locale="pt-BR"
                            minimumDate={dataMinima(campo)}
                            onChange={(event, data) => {
                                if (data) {
                                    selecionarData(campo, data);
                                }
                            }}
                        />

                        <TouchableOpacity
                            style={styles.botaoFechar}
                            onPress={() => setCalendarioIOS(null)}
                        >
                            <Text style={styles.textoFechar}>
                                Concluir
                            </Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        );
    }

    async function cadastrar() {
        if (salvando) return;

        const nome = form.guest_name.trim();
        const quarto = Number(form.room_number);

        if (
            !/^[\p{L}]+(?:\s+[\p{L}]+)*$/u.test(nome) ||
            !Number.isSafeInteger(quarto) ||
            quarto <= 0
        ) {
            Alert.alert(
                'Dados inválidos',
                'Informe um nome e número de quarto válidos.'
            );
            return;
        }

        if (!form.check_in || !form.check_out) {
            Alert.alert(
                'Datas obrigatórias',
                'Selecione o check-in e o check-out.'
            );
            return;
        }

        if (form.check_in < formatarISO(new Date())) {
            Alert.alert(
                'Data inválida',
                'O check-in não pode ser anterior a hoje.'
            );
            return;
        }

        if (form.check_out <= form.check_in) {
            Alert.alert(
                'Datas inválidas',
                'O check-out deve ser posterior ao check-in.'
            );
            return;
        }

        setSalvando(true);

        try {
            await adicionarOperacao('reservation.create', {
                guest_name: nome,
                room_number: quarto,
                check_in: form.check_in,
                check_out: form.check_out
            });

            setForm({
                guest_name: '',
                room_number: '',
                check_in: '',
                check_out: ''
            });

            setCalendarioIOS(null);

            Alert.alert(
                'Reserva registrada',
                'Operação salva localmente e aguardando sincronização.'
            );

            onSuccess?.();

            // A reserva será enviada se a API estiver disponível.
            sincronizarOperacoes().catch(console.error);

        } catch (error) {
            Alert.alert('Erro ao salvar', error.message);
        } finally {
            setSalvando(false);
        }
    }

    return (
        <View style={styles.container}>
            <Text style={styles.titulo}>Nova reserva</Text>

            <Text style={styles.label}>Nome do hóspede</Text>

            <TextInput
                style={styles.input}
                placeholder="Nome completo"
                placeholderTextColor="#94A3B8"
                value={form.guest_name}
                onChangeText={v => alterar('guest_name', v)}
            />

            <Text style={styles.label}>Número do quarto</Text>

            <TextInput
                style={styles.input}
                placeholder="Ex: 101"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                value={form.room_number}
                onChangeText={v => alterar('room_number', v)}
            />

            {renderizarCampoData('check_in', 'Check-in')}

            {renderizarCampoData('check_out', 'Check-out')}

            <TouchableOpacity
                style={[
                    styles.botaoCadastrar,
                    salvando && styles.botaoDesabilitado
                ]}
                onPress={cadastrar}
                disabled={salvando}
            >
                <Text style={styles.textoBotao}>
                    {salvando
                        ? 'Salvando...'
                        : 'Cadastrar reserva'}
                </Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
        padding: 20,
        marginBottom: 20,
        elevation: 2
    },

    titulo: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#03465C',
        marginBottom: 20
    },

    label: {
        fontSize: 14,
        fontWeight: '600',
        color: '#334155',
        marginBottom: 8
    },

    input: {
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 8,
        padding: 13,
        marginBottom: 18,
        color: '#172B4D',
        fontSize: 14,
        backgroundColor: '#FFFFFF'
    },

    campoData: {
        marginBottom: 18
    },

    botaoData: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#B6E3F5',
        borderRadius: 10,
        paddingHorizontal: 14,
        paddingVertical: 14,
        backgroundColor: '#F8FCFE'
    },

    textoData: {
        fontSize: 14,
        color: '#03465C'
    },

    placeholderData: {
        color: '#94A3B8'
    },

    iconeCalendario: {
        color: '#176B87',
        fontSize: 23
    },

    calendarioIOS: {
        backgroundColor: '#FFFFFF',
        marginTop: 8,
        borderRadius: 10,
        overflow: 'hidden'
    },

    botaoFechar: {
        alignItems: 'center',
        padding: 12
    },

    textoFechar: {
        color: '#176B87',
        fontWeight: 'bold'
    },

    botaoCadastrar: {
        backgroundColor: '#176B87',
        padding: 15,
        borderRadius: 9,
        alignItems: 'center',
        marginTop: 8
    },

    botaoDesabilitado: {
        opacity: 0.6
    },

    textoBotao: {
        color: '#FFFFFF',
        fontWeight: 'bold',
        fontSize: 14
    }
});
