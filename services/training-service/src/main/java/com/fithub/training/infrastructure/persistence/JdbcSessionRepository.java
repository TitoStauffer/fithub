package com.fithub.training.infrastructure.persistence;

import com.fithub.training.domain.session.HistoryFilter;
import com.fithub.training.domain.session.SessionRepository;
import com.fithub.training.domain.session.WorkoutSession;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Sessões de treino no Postgres do training-service (migration V10). */
@Repository
class JdbcSessionRepository implements SessionRepository {

    private static final String SELECT = """
            select id, client_id, plan_id, version_id, division_position, started_at, finished_at, comment, feeling
            from workout_session
            """;

    private final JdbcClient jdbc;

    JdbcSessionRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void save(WorkoutSession session) {
        // Iniciar grava a sessão; finalizar só preenche finished_at e nunca desfaz uma finalização. O comentário tem
        // gravação própria (saveFeedback): assim, finalizar e comentar ao mesmo tempo não apagam um ao outro.
        jdbc.sql("""
                        insert into workout_session (id, client_id, plan_id, version_id, division_position, started_at,
                            finished_at, comment, feeling)
                        values (:id, :clientId, :planId, :versionId, :division, :startedAt, :finishedAt, :comment,
                            :feeling)
                        on conflict (id) do update set
                            finished_at = coalesce(workout_session.finished_at, excluded.finished_at)
                        """)
                .param("id", session.id())
                .param("clientId", session.clientId())
                .param("planId", session.planId())
                .param("versionId", session.versionId())
                .param("division", session.divisionPosition())
                .param("startedAt", Timestamp.from(session.startedAt()))
                .param("finishedAt", session.finishedAt() == null ? null : Timestamp.from(session.finishedAt()))
                .param("comment", session.comment())
                .param("feeling", session.feeling())
                .update();
    }

    @Override
    public void saveFeedback(WorkoutSession session) {
        jdbc.sql("update workout_session set comment = :comment, feeling = :feeling where id = :id")
                .param("id", session.id())
                .param("comment", session.comment())
                .param("feeling", session.feeling())
                .update();
    }

    @Override
    public Optional<WorkoutSession> findById(UUID id) {
        return jdbc.sql(SELECT + "where id = :id")
                .param("id", id)
                .query(JdbcSessionRepository::toSession)
                .optional();
    }

    @Override
    public Optional<WorkoutSession> lastFinished(UUID planId) {
        return jdbc.sql(SELECT
                        + "where plan_id = :planId and finished_at is not null order by finished_at desc limit 1")
                .param("planId", planId)
                .query(JdbcSessionRepository::toSession)
                .optional();
    }

    @Override
    public Optional<WorkoutSession> open(UUID planId) {
        return jdbc.sql(SELECT + "where plan_id = :planId and finished_at is null")
                .param("planId", planId)
                .query(JdbcSessionRepository::toSession)
                .optional();
    }

    @Override
    public List<FinishedSummary> finished(UUID clientId, HistoryFilter filter, int offset, int limit) {
        // O nome da ficha e o do treino são os da versão em que a sessão foi feita (BR-09).
        return jdbc.sql("""
                        select ws.id, ws.plan_id, v.name as plan_name, ws.division_position, d.letter,
                            d.name as division_name, ws.started_at, ws.finished_at, ws.feeling,
                            (select count(*) from workout_set s where s.session_id = ws.id) as set_count
                        from workout_session ws
                        join workout_plan_version v on v.id = ws.version_id
                        left join workout_division d on d.version_id = ws.version_id
                            and d.position = ws.division_position
                        where ws.client_id = :clientId and ws.finished_at is not null
                        """ + FILTER + """
                        order by ws.started_at desc, ws.id
                        offset :offset limit :limit
                        """)
                .param("clientId", clientId)
                .params(filterParams(filter))
                .param("offset", offset)
                .param("limit", limit)
                .query((row, index) -> new FinishedSummary(
                        row.getObject("id", UUID.class),
                        row.getObject("plan_id", UUID.class),
                        row.getString("plan_name"),
                        row.getInt("division_position"),
                        row.getString("letter"),
                        row.getString("division_name"),
                        row.getTimestamp("started_at").toInstant(),
                        row.getTimestamp("finished_at").toInstant(),
                        row.getInt("set_count"),
                        row.getObject("feeling", Integer.class)))
                .list();
    }

    @Override
    public long countFinished(UUID clientId, HistoryFilter filter) {
        return jdbc.sql("""
                        select count(*) from workout_session ws
                        left join workout_division d on d.version_id = ws.version_id
                            and d.position = ws.division_position
                        where ws.client_id = :clientId and ws.finished_at is not null
                        """ + FILTER)
                .param("clientId", clientId)
                .params(filterParams(filter))
                .query(Long.class)
                .single();
    }

    /**
     * Filtros do histórico (DEV-0282): a letra da divisão na versão da sessão e um exercício registrado nela, pelo nome
     * sem acento (`fold_search`, V5). Parâmetro nulo não filtra; `%` e `_` do texto buscado são literais.
     */
    private static final String FILTER = """
            and (cast(:division as text) is null or d.letter = cast(:division as text))
            and (cast(:exercise as text) is null or exists (
                select 1 from workout_set s join exercise e on e.id = s.exercise_id
                where s.session_id = ws.id
                    and e.search_name like '%' || fold_search(cast(:exercise as text)) || '%' escape '\\'))
            """;

    private static Map<String, Object> filterParams(HistoryFilter filter) {
        Map<String, Object> params = new HashMap<>();
        params.put("division", filter.division());
        params.put(
                "exercise",
                filter.exercise() == null
                        ? null
                        : filter.exercise()
                                .replace("\\", "\\\\")
                                .replace("%", "\\%")
                                .replace("_", "\\_"));
        return params;
    }

    private static WorkoutSession toSession(ResultSet row, int index) throws SQLException {
        Timestamp finishedAt = row.getTimestamp("finished_at");
        return new WorkoutSession(
                row.getObject("id", UUID.class),
                row.getObject("client_id", UUID.class),
                row.getObject("plan_id", UUID.class),
                row.getObject("version_id", UUID.class),
                row.getInt("division_position"),
                row.getTimestamp("started_at").toInstant(),
                finishedAt == null ? null : finishedAt.toInstant(),
                row.getString("comment"),
                row.getObject("feeling", Integer.class));
    }
}
