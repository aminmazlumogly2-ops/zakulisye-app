import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme';
import { listRoles } from '../db';
import { LargeTitle, Pill } from '../components/ui';
import MentorChat from '../components/MentorChat';

export default function MentorScreen({ onOpenSettings, version }) {
  const { theme } = useTheme();
  const [roles, setRoles] = useState([]);
  const [roleId, setRoleId] = useState(null);

  useEffect(() => {
    let alive = true;
    listRoles()
      .then((r) => {
        if (!alive) return;
        const list = r || [];
        setRoles(list);
        setRoleId((cur) => (cur && list.some((x) => x.id === cur) ? cur : list[0] ? list[0].id : null));
      })
      .catch(() => { if (alive) setRoles([]); });
    return () => { alive = false; };
  }, [version]);

  const role = roles.find((r) => r.id === roleId) || null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <LargeTitle sub="Чат с Наставником по выбранной роли — ответы остаются в чате и не меняют материалы роли">Наставник</LargeTitle>

      {roles.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingBottom: 4 }}>
          {roles.map((r) => <Pill key={r.id} label={r.title} active={r.id === roleId} onPress={() => setRoleId(r.id)} />)}
        </View>
      ) : (
        <Text style={{ paddingHorizontal: 16, fontSize: 13, color: theme.text2 }}>Ролей пока нет — создайте роль на вкладке «Роли».</Text>
      )}

      <MentorChat role={role} version={version} onOpenSettings={onOpenSettings} />
    </View>
  );
}
