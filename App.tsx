import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { classifyTodos } from './src/ai';
import { startBackgroundScan, stopBackgroundScan } from './src/background';
import { PRESETS } from './src/providers';
import { emptyData, getApiKey, loadData, mergePlaces, needsScan, saveData, setApiKey } from './src/store';
import type { Category, Data, Group, Priority, ProviderId, Todo } from './src/types';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

const PRIO: Record<Priority, { label: string; color: string }> = {
  1: { label: 'Dringend', color: '#d32f2f' },
  2: { label: 'Hoch', color: '#f57c00' },
  3: { label: 'Normal', color: '#1976d2' },
  4: { label: 'Irgendwann', color: '#757575' },
};
const COLORS = ['#e57373', '#64b5f6', '#81c784', '#ffb74d', '#ba68c8', '#4db6ac', '#a1887f'];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export default function App() {
  const [data, setData] = useState<Data>(emptyData());
  const [editing, setEditing] = useState<Todo | null>(null);
  const [settings, setSettings] = useState(false);
  const [catFilter, setCatFilter] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  useEffect(() => {
    loadData().then(setData);
  }, []);

  const update = (next: Data) => {
    setData(next);
    saveData(next);
  };

  // KI-Scan im Vordergrund direkt nach dem Speichern; schlägt er fehl (offline, kein Key, KI aus),
  // holt der Hintergrund-Scan das unterwegs nach.
  const scanNow = async () => {
    const fresh = await loadData();
    const results = await classifyTodos(fresh.todos.filter(needsScan), fresh.ai).catch(() => []);
    if (results.length) setData(await mergePlaces(results));
  };

  const saveTodo = (todo: Todo) => {
    const exists = data.todos.some((t) => t.id === todo.id);
    update({ ...data, todos: exists ? data.todos.map((t) => (t.id === todo.id ? todo : t)) : [...data.todos, todo] });
    setEditing(null);
    setTimeout(scanNow, 0);
  };

  const sections = useMemo(() => {
    const visible = data.todos
      .filter((t) => (showDone ? true : !t.done))
      .filter((t) => !catFilter || t.categoryIds.includes(catFilter))
      .sort((a, b) => Number(a.done) - Number(b.done) || a.priority - b.priority || a.createdAt - b.createdAt);
    const groups: (Group | null)[] = [...data.groups, null];
    return groups
      .map((g) => ({ group: g, todos: visible.filter((t) => t.groupId === (g?.id ?? null) || (!g && !data.groups.some((x) => x.id === t.groupId))) }))
      .filter((s) => s.todos.length);
  }, [data, catFilter, showDone]);

  return (
    <View style={s.screen}>
      <View style={s.header}>
        <Text style={s.h1}>todoplus</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Einstellungen" onPress={() => setSettings(true)} style={s.iconBtn}>
          <Text style={s.iconTxt}>⚙︎</Text>
        </Pressable>
      </View>

      <ScrollView horizontal style={s.filterBar} contentContainerStyle={s.row} showsHorizontalScrollIndicator={false}>
        <Chip label="Alle" active={!catFilter} onPress={() => setCatFilter(null)} />
        {data.categories.map((c) => (
          <Chip key={c.id} label={c.name} color={c.color} active={catFilter === c.id} onPress={() => setCatFilter(catFilter === c.id ? null : c.id)} />
        ))}
        <Chip label={showDone ? 'Erledigte ausblenden' : 'Erledigte zeigen'} active={showDone} onPress={() => setShowDone(!showDone)} />
      </ScrollView>

      <FlatList
        data={sections}
        keyExtractor={(sec) => sec.group?.id ?? 'none'}
        contentContainerStyle={{ paddingBottom: 120 }}
        ListEmptyComponent={<Text style={s.empty}>Noch keine Todos. Tippe auf +</Text>}
        renderItem={({ item: sec }) => (
          <View>
            <Text style={s.groupTitle}>{sec.group?.name ?? 'Ohne Gruppe'}</Text>
            {sec.todos.map((t) => (
              <TodoRow
                key={t.id}
                todo={t}
                categories={data.categories}
                onToggle={() => update({ ...data, todos: data.todos.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)) })}
                onPress={() => setEditing(t)}
              />
            ))}
          </View>
        )}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Neues Todo"
        style={s.fab}
        onPress={() =>
          setEditing({ id: uid(), title: '', notes: '', priority: 3, groupId: null, categoryIds: catFilter ? [catFilter] : [], done: false, createdAt: Date.now() })
        }
      >
        <Text style={s.fabTxt}>+</Text>
      </Pressable>

      {editing && (
        <TodoEditor
          todo={editing}
          data={data}
          onChangeMeta={(groups, categories) => update({ ...data, groups, categories })}
          onSave={saveTodo}
          onDelete={() => {
            update({ ...data, todos: data.todos.filter((t) => t.id !== editing.id) });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {settings && <Settings data={data} onChange={update} onClose={() => setSettings(false)} onScan={scanNow} />}
      <StatusBar style="auto" />
    </View>
  );
}

function TodoRow({ todo, categories, onToggle, onPress }: { todo: Todo; categories: Category[]; onToggle: () => void; onPress: () => void }) {
  const cats = categories.filter((c) => todo.categoryIds.includes(c.id));
  return (
    <Pressable onPress={onPress} style={s.todo} accessibilityLabel={`${todo.title}, Priorität ${PRIO[todo.priority].label}`}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: todo.done }}
        hitSlop={10}
        style={[s.check, { borderColor: PRIO[todo.priority].color }, todo.done && { backgroundColor: PRIO[todo.priority].color }]}
      />
      <View style={{ flex: 1 }}>
        <Text style={[s.todoTitle, todo.done && s.doneTxt]}>{todo.title}</Text>
        <View style={s.row}>
          {cats.map((c) => (
            <Text key={c.id} style={[s.tag, { backgroundColor: c.color }]}>{c.name}</Text>
          ))}
          {!!todo.places?.length && <Text style={s.place}>📍 {todo.places.map((p) => p.split('=')[1]).join(', ')}</Text>}
        </View>
      </View>
    </Pressable>
  );
}

function TodoEditor(props: {
  todo: Todo;
  data: Data;
  onChangeMeta: (groups: Group[], categories: Category[]) => void;
  onSave: (t: Todo) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { data } = props;
  const [t, setT] = useState(props.todo);
  const [newGroup, setNewGroup] = useState('');
  const [newCat, setNewCat] = useState('');
  const isNew = !data.todos.some((x) => x.id === t.id);

  const addGroup = () => {
    if (!newGroup.trim()) return;
    const g = { id: uid(), name: newGroup.trim() };
    props.onChangeMeta([...data.groups, g], data.categories);
    setT({ ...t, groupId: g.id });
    setNewGroup('');
  };
  const addCat = () => {
    if (!newCat.trim()) return;
    const c = { id: uid(), name: newCat.trim(), color: COLORS[data.categories.length % COLORS.length] };
    props.onChangeMeta(data.groups, [...data.categories, c]);
    setT({ ...t, categoryIds: [...t.categoryIds, c.id] });
    setNewCat('');
  };

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <ScrollView style={s.sheet} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Pressable onPress={props.onClose}><Text style={s.link}>Abbrechen</Text></Pressable>
          <Pressable onPress={() => t.title.trim() && props.onSave({ ...t, title: t.title.trim() })}>
            <Text style={[s.link, s.bold, !t.title.trim() && { opacity: 0.4 }]}>Sichern</Text>
          </Pressable>
        </View>
        <TextInput style={s.input} placeholder="Was ist zu tun?" value={t.title} onChangeText={(title) => setT({ ...t, title })} autoFocus={isNew} />
        <TextInput style={[s.input, { minHeight: 70 }]} placeholder="Notizen" multiline value={t.notes} onChangeText={(notes) => setT({ ...t, notes })} />

        <Text style={s.label}>Priorität</Text>
        <View style={s.row}>
          {([1, 2, 3, 4] as Priority[]).map((p) => (
            <Chip key={p} label={PRIO[p].label} color={PRIO[p].color} active={t.priority === p} onPress={() => setT({ ...t, priority: p })} />
          ))}
        </View>

        <Text style={s.label}>Gruppe</Text>
        <View style={s.row}>
          <Chip label="Keine" active={!t.groupId} onPress={() => setT({ ...t, groupId: null })} />
          {data.groups.map((g) => (
            <Chip key={g.id} label={g.name} active={t.groupId === g.id} onPress={() => setT({ ...t, groupId: g.id })} />
          ))}
        </View>
        <TextInput style={s.input} placeholder="+ Neue Gruppe" value={newGroup} onChangeText={setNewGroup} onSubmitEditing={addGroup} returnKeyType="done" />

        <Text style={s.label}>Kategorien</Text>
        <View style={s.row}>
          {data.categories.map((c) => {
            const on = t.categoryIds.includes(c.id);
            return (
              <Chip key={c.id} label={c.name} color={c.color} active={on}
                onPress={() => setT({ ...t, categoryIds: on ? t.categoryIds.filter((x) => x !== c.id) : [...t.categoryIds, c.id] })} />
            );
          })}
        </View>
        <TextInput style={s.input} placeholder="+ Neue Kategorie" value={newCat} onChangeText={setNewCat} onSubmitEditing={addCat} returnKeyType="done" />

        {!!t.places?.length && <Text style={s.hint}>KI: erledigbar bei {t.places.join(', ')}</Text>}
        {!isNew && (
          <Pressable onPress={props.onDelete} style={{ marginTop: 24 }}>
            <Text style={[s.link, { color: '#d32f2f' }]}>Todo löschen</Text>
          </Pressable>
        )}
      </ScrollView>
    </Modal>
  );
}

function Settings({ data, onChange, onClose, onScan }: { data: Data; onChange: (d: Data) => void; onClose: () => void; onScan: () => Promise<void> }) {
  const { ai } = data;
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [model, setModel] = useState(ai?.model ?? '');
  const [baseUrl, setBaseUrl] = useState(ai?.baseUrl ?? '');
  const provider = ai?.provider;
  useEffect(() => {
    setHasKey(false);
    if (provider) getApiKey(provider).then((k) => setHasKey(!!k));
  }, [provider]);

  const pick = async (p: ProviderId | null) => {
    if (!p) {
      await stopBackgroundScan();
      onChange({ ...data, ai: null, locationEnabled: false });
      return;
    }
    const { model, baseUrl } = PRESETS[p];
    setModel(model);
    setBaseUrl(baseUrl);
    setKey('');
    onChange({ ...data, ai: { provider: p, model, baseUrl } });
  };

  const save = async () => {
    if (!ai) return;
    if (key.trim()) await setApiKey(ai.provider, key.trim());
    setHasKey(hasKey || !!key.trim());
    setKey('');
    onChange({ ...data, ai: { ...ai, model: model.trim(), baseUrl: baseUrl.trim() } });
    onScan();
  };

  const test = async () => {
    if (!ai) return;
    try {
      await save();
      const sample = { id: 't', title: 'Milch kaufen', notes: '', priority: 3, groupId: null, categoryIds: [], done: false, createdAt: 0 } as Todo;
      const r = await classifyTodos([sample], { ...ai, model: model.trim(), baseUrl: baseUrl.trim() });
      Alert.alert('KI-Test', r[0] ? `Orte: ${r[0].places?.join(', ') || '(keine)'}` : 'Keine Antwort (Key fehlt oder Antwort unlesbar).');
    } catch (e) {
      Alert.alert('KI-Test fehlgeschlagen', e instanceof Error ? e.message : String(e));
    }
  };

  const toggleLocation = async (on: boolean) => {
    if (on && !(await startBackgroundScan())) {
      Alert.alert('Standort', 'Bitte Standortzugriff auf „Immer“ erlauben, damit todoplus unterwegs prüfen kann.');
      return;
    }
    if (!on) await stopBackgroundScan();
    onChange({ ...data, locationEnabled: on });
  };

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={s.sheet} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Text style={s.h1}>Einstellungen</Text>
          <Pressable onPress={onClose}><Text style={[s.link, s.bold]}>Fertig</Text></Pressable>
        </View>

        <Text style={s.label}>KI (optional)</Text>
        <View style={s.row}>
          <Chip label="Aus" active={!ai} onPress={() => pick(null)} />
          {(Object.keys(PRESETS) as ProviderId[]).map((p) => (
            <Chip key={p} label={PRESETS[p].label} active={provider === p} onPress={() => pick(p)} />
          ))}
        </View>
        {ai && provider ? (
          <>
            <Text style={s.hint}>{PRESETS[provider].hint}</Text>
            <TextInput style={s.input} placeholder="Modell" autoCapitalize="none" value={model} onChangeText={setModel} />
            {provider !== 'anthropic' && (
              <TextInput style={s.input} placeholder="Basis-URL, z. B. https://…/v1" autoCapitalize="none" keyboardType="url" value={baseUrl} onChangeText={setBaseUrl} />
            )}
            <TextInput
              style={s.input}
              placeholder={hasKey ? '(gespeichert) – neuen Key eintippen zum Ersetzen' : provider === 'custom' ? 'API-Key (optional)' : 'API-Key'}
              secureTextEntry
              autoCapitalize="none"
              value={key}
              onChangeText={setKey}
            />
            <View style={s.row}>
              <Chip label="Speichern" active onPress={save} />
              <Chip label="Testen" onPress={test} />
              {hasKey && <Chip label="Key löschen" onPress={async () => { await setApiKey(ai.provider, ''); setHasKey(false); }} />}
            </View>
            <Text style={s.hint}>
              Der Key liegt verschlüsselt im Schlüsselbund des Geräts. Titel und Notizen deiner Todos werden an den gewählten Anbieter gesendet.
            </Text>
          </>
        ) : (
          <Text style={s.hint}>Ohne KI funktioniert die Todo-Liste vollständig. Nur der Unterwegs-Assistent braucht eine KI.</Text>
        )}

        <View style={[s.row, { justifyContent: 'space-between', alignItems: 'center', marginTop: 24 }]}>
          <Text style={s.todoTitle}>Unterwegs-Assistent</Text>
          <Switch value={data.locationEnabled} onValueChange={toggleLocation} disabled={!ai} accessibilityLabel="Unterwegs-Assistent" />
        </View>
        <Text style={s.hint}>
          {ai
            ? 'Prüft im Hintergrund stromsparend, ob du dich bewegst, und meldet sich, wenn ein offenes Todo in deiner Nähe erledigt werden kann.'
            : 'Braucht eine KI'}
        </Text>
      </ScrollView>
    </Modal>
  );
}

function Chip({ label, active, color = '#1976d2', onPress }: { label: string; active?: boolean; color?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }}
      style={[s.chip, { borderColor: color }, active && { backgroundColor: color }]}>
      <Text style={{ color: active ? '#fff' : color, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f6f7f9', paddingTop: 56 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 },
  h1: { fontSize: 28, fontWeight: '800' },
  iconBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  iconTxt: { fontSize: 24 },
  filterBar: { flexGrow: 0, paddingHorizontal: 12, marginBottom: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  groupTitle: { fontSize: 13, fontWeight: '700', color: '#666', textTransform: 'uppercase', marginTop: 16, marginBottom: 6, marginHorizontal: 16 },
  todo: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', backgroundColor: '#fff', marginHorizontal: 12, marginBottom: 6, padding: 14, borderRadius: 12 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, marginTop: 1 },
  todoTitle: { fontSize: 16, fontWeight: '500', marginBottom: 4 },
  doneTxt: { textDecorationLine: 'line-through', color: '#999' },
  tag: { color: '#fff', fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  place: { fontSize: 12, color: '#555' },
  empty: { textAlign: 'center', color: '#888', marginTop: 60 },
  fab: { position: 'absolute', right: 20, bottom: 40, width: 60, height: 60, borderRadius: 30, backgroundColor: '#1976d2', alignItems: 'center', justifyContent: 'center', elevation: 4 },
  fabTxt: { color: '#fff', fontSize: 32, lineHeight: 34 },
  sheet: { flex: 1, padding: 16, paddingTop: 24, backgroundColor: '#fff' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, fontSize: 16, marginVertical: 6 },
  label: { fontWeight: '700', marginTop: 18, marginBottom: 6 },
  link: { fontSize: 17, color: '#1976d2', paddingVertical: 10 },
  bold: { fontWeight: '700' },
  chip: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36 },
  hint: { color: '#666', fontSize: 13, marginTop: 6 },
});
