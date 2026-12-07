//! Pure placement calculations adapted from TaskbarWidgets' layout helpers.
//!
//! This module has no Win32, Explorer, file, or process access. See
//! `third_party/TaskbarWidgets/UPSTREAM.md` for provenance and license details.

const MAX_OFFSET_PX: i32 = 640;
const MAX_WIDGET_WIDTH: f64 = 4096.0;

/// Intervalo horizontal definido por início e fim no mesmo eixo de coordenadas.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HorizontalSpan {
    /// Coordenada inicial do intervalo.
    pub start: f64,
    /// Coordenada final do intervalo; deve ser maior que `start` para formar um intervalo válido.
    pub end: f64,
}

/// Retângulo de um controle em coordenadas físicas da tela.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ScreenRectangle {
    /// Coordenada horizontal da borda esquerda em pixels físicos.
    pub left: f64,
    /// Coordenada vertical do topo em pixels físicos.
    pub top: f64,
    /// Coordenada horizontal da borda direita em pixels físicos.
    pub right: f64,
    /// Coordenada vertical da base em pixels físicos.
    pub bottom: f64,
}

/// Configuração geométrica usada para calcular a posição de um widget.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PositionedWidget {
    /// Largura na mesma unidade usada pelo canvas de destino.
    pub width: f64,
    /// Ponto horizontal de referência, limitado de 0% (início) a 100% (fim).
    pub anchor_percent: i32,
    /// Ajuste em pixels em torno da âncora; o cálculo limita o valor aceito.
    pub offset_px: i32,
}

/// Forma compacta salva para reconstruir a posição independente do widget.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PersistedWidgetPosition {
    /// Percentual do espaço utilizável onde o widget fica ancorado.
    pub anchor_percent: i32,
    /// Ajuste em pixels aplicado após escolher o percentual.
    pub offset_px: i32,
}

/// Converte um obstáculo em coordenadas físicas de tela para o eixo lógico do canvas da taskbar.
///
/// # Parâmetros
/// - `obstacle`: retângulo físico do controle que precisa ser evitado, em pixels de tela.
/// - `taskbar_band`: retângulo físico da faixa da taskbar; controles com pouca sobreposição vertical são ignorados.
/// - `canvas_screen_left`: coordenada física da borda esquerda do canvas na tela.
/// - `dpi_scale`: fator físico/lógico do monitor; deve ser finito e maior que zero.
/// - `canvas_width`: largura lógica disponível para o canvas, na mesma unidade do resultado.
/// - `clearance`: margem lógica adicionada ao redor do obstáculo, na mesma unidade do canvas.
///
/// # Retorno
/// O intervalo horizontal projetado, ou `None` se a geometria for inválida, ficar fora do canvas ou não cruzar a faixa da taskbar.
pub fn project_screen_obstacle_to_canvas(
    obstacle: ScreenRectangle,
    taskbar_band: ScreenRectangle,
    canvas_screen_left: f64,
    dpi_scale: f64,
    canvas_width: f64,
    clearance: f64,
) -> Option<HorizontalSpan> {
    if !rect_is_finite(obstacle)
        || !rect_is_finite(taskbar_band)
        || !canvas_screen_left.is_finite()
        || !dpi_scale.is_finite()
        || !canvas_width.is_finite()
        || !clearance.is_finite()
        || dpi_scale <= 0.0
        || canvas_width <= 0.0
        || obstacle.right <= obstacle.left
        || obstacle.bottom <= obstacle.top
        || taskbar_band.right <= taskbar_band.left
        || taskbar_band.bottom <= taskbar_band.top
    {
        return None;
    }

    let obstacle_height = obstacle.bottom - obstacle.top;
    let vertical_overlap =
        obstacle.bottom.min(taskbar_band.bottom) - obstacle.top.max(taskbar_band.top);
    if vertical_overlap <= 0.0 || vertical_overlap * 2.0 < obstacle_height {
        return None;
    }

    let safe_clearance = clearance.max(0.0);
    let projected = HorizontalSpan {
        start: (obstacle.left - canvas_screen_left) / dpi_scale - safe_clearance,
        end: (obstacle.right - canvas_screen_left) / dpi_scale + safe_clearance,
    };
    if !projected.start.is_finite()
        || !projected.end.is_finite()
        || projected.end <= 0.0
        || projected.start >= canvas_width
    {
        return None;
    }

    Some(projected)
}

/// Calcula a borda esquerda do widget usando uma âncora relativa à largura inteira do canvas.
///
/// # Parâmetros
/// - `widget`: largura, percentual da âncora e deslocamento persistido; a largura e o deslocamento usam a unidade do canvas.
/// - `available_width`: largura total do canvas; precisa ser finita e não negativa.
///
/// # Retorno
/// Coordenada da borda esquerda, ou `None` se as dimensões forem inválidas.
pub fn anchored_left(widget: PositionedWidget, available_width: f64) -> Option<f64> {
    if !valid_canvas_and_widget(widget.width, available_width) {
        return None;
    }

    let anchor = available_width * widget.anchor_percent.clamp(0, 100) as f64 / 100.0;
    let left = anchor - widget.width
        + widget.offset_px.clamp(-MAX_OFFSET_PX, MAX_OFFSET_PX) as f64;
    left.is_finite().then_some(left)
}

/// Calcula a borda esquerda e mantém o widget dentro da largura disponível.
///
/// # Parâmetros
/// - `widget`: largura, âncora percentual e deslocamento do widget na unidade do canvas.
/// - `available_width`: largura do canvas; a função limita o resultado para que o widget não ultrapasse as bordas.
///
/// # Retorno
/// Coordenada da borda esquerda já limitada ao canvas, ou `None` para dimensões inválidas.
pub fn independent_left(widget: PositionedWidget, available_width: f64) -> Option<f64> {
    if !valid_canvas_and_widget(widget.width, available_width) {
        return None;
    }

    let usable_width = (available_width - widget.width).max(0.0);
    let requested = usable_width * widget.anchor_percent.clamp(0, 100) as f64 / 100.0
        + widget.offset_px.clamp(-MAX_OFFSET_PX, MAX_OFFSET_PX) as f64;
    requested
        .is_finite()
        .then(|| requested.clamp(0.0, usable_width))
}

/// Converte uma posição horizontal em âncora percentual e deslocamento persistíveis.
///
/// # Parâmetros
/// - `left`: posição desejada da borda esquerda, medida a partir do início do canvas.
/// - `widget_width`: largura do widget na mesma unidade de `left`.
/// - `available_width`: largura do canvas na mesma unidade; deve comportar as dimensões finitas.
///
/// # Retorno
/// Âncora e deslocamento limitados aos valores aceitos, ou `None` se a geometria for inválida.
pub fn position_for_independent_left(
    left: f64,
    widget_width: f64,
    available_width: f64,
) -> Option<PersistedWidgetPosition> {
    if !valid_canvas_and_widget(widget_width, available_width) || !left.is_finite() {
        return None;
    }

    let usable_width = (available_width - widget_width).max(0.0);
    if usable_width <= 0.0 {
        return Some(PersistedWidgetPosition {
            anchor_percent: 100,
            offset_px: 0,
        });
    }

    let clamped_left = left.clamp(0.0, usable_width);
    let anchor_percent =
        (clamped_left * 100.0 / usable_width).round().clamp(0.0, 100.0) as i32;
    let anchor_left = usable_width * anchor_percent as f64 / 100.0;
    let offset_px = (clamped_left - anchor_left)
        .round()
        .clamp(-MAX_OFFSET_PX as f64, MAX_OFFSET_PX as f64) as i32;

    Some(PersistedWidgetPosition {
        anchor_percent,
        offset_px,
    })
}

/// Lista os intervalos horizontais livres entre os obstáculos, da esquerda para a direita.
///
/// # Parâmetros
/// - `left_bound`: início inclusivo do eixo que será analisado.
/// - `right_bound`: fim do eixo; precisa ser finito e maior que `left_bound`.
/// - `obstacles`: intervalos ocupados emprestados somente para leitura; os que se sobrepõem são unidos.
///
/// # Retorno
/// Vetor de vãos livres; uma entrada inválida retorna um vetor vazio.
pub fn compute_free_gaps(
    left_bound: f64,
    right_bound: f64,
    obstacles: &[HorizontalSpan],
) -> Vec<HorizontalSpan> {
    if !left_bound.is_finite() || !right_bound.is_finite() || right_bound <= left_bound {
        return Vec::new();
    }

    let mut blocked: Vec<_> = obstacles
        .iter()
        .filter(|obstacle| {
            obstacle.start.is_finite()
                && obstacle.end.is_finite()
                && obstacle.end > obstacle.start
        })
        .filter_map(|obstacle| {
            let start = left_bound.max(obstacle.start);
            let end = right_bound.min(obstacle.end);
            (end > start).then_some(HorizontalSpan { start, end })
        })
        .collect();
    blocked.sort_by(|left, right| {
        left.start
            .total_cmp(&right.start)
            .then_with(|| left.end.total_cmp(&right.end))
    });

    let mut gaps = Vec::new();
    let mut cursor = left_bound;
    for obstacle in blocked {
        if obstacle.start > cursor {
            gaps.push(HorizontalSpan {
                start: cursor,
                end: obstacle.start,
            });
        }
        cursor = cursor.max(obstacle.end);
    }
    if cursor < right_bound {
        gaps.push(HorizontalSpan {
            start: cursor,
            end: right_bound,
        });
    }

    gaps
}

/// Escolhe o vão que permite o widget com o menor deslocamento da posição preferida.
///
/// # Parâmetros
/// - `preferred_left`: posição preferida da borda esquerda, no mesmo eixo dos vãos.
/// - `gaps`: vãos previamente calculados, emprestados somente para leitura.
/// - `width`: largura positiva do widget na mesma unidade do eixo.
///
/// # Retorno
/// Posição que cabe no vão mais próximo, ou `None` se a entrada for inválida ou nenhum vão comportar o widget.
pub fn place_in_fitting_gap(
    preferred_left: f64,
    gaps: &[HorizontalSpan],
    width: f64,
) -> Option<f64> {
    if !preferred_left.is_finite() || !width.is_finite() || width <= 0.0 {
        return None;
    }

    gaps.iter()
        .filter(|gap| {
            gap.start.is_finite()
                && gap.end.is_finite()
                && gap.end > gap.start
                && gap.end - gap.start >= width
        })
        .map(|gap| preferred_left.clamp(gap.start, gap.end - width))
        .min_by(|left, right| {
            (left - preferred_left)
                .abs()
                .total_cmp(&(right - preferred_left).abs())
        })
}

/// Encontra um vão, posiciona o widget e acrescenta sua área à lista de obstáculos.
///
/// # Parâmetros
/// - `preferred_left`: borda esquerda preferida para reduzir o deslocamento visual.
/// - `left_bound`: início do eixo disponível.
/// - `right_bound`: fim do eixo disponível; deve ser maior que `left_bound`.
/// - `width`: largura positiva do widget, na unidade do eixo.
/// - `obstacles`: intervalos existentes e mutáveis; ao obter posição, recebe a reserva do novo widget.
/// - `clearance`: margem ao redor da reserva; valores negativos são tratados como zero.
///
/// # Retorno
/// Borda esquerda escolhida, ou `None` se não houver vão adequado ou se a entrada for inválida.
pub fn place_and_reserve(
    preferred_left: f64,
    left_bound: f64,
    right_bound: f64,
    width: f64,
    obstacles: &mut Vec<HorizontalSpan>,
    clearance: f64,
) -> Option<f64> {
    if !clearance.is_finite() {
        return None;
    }
    let gaps = compute_free_gaps(left_bound, right_bound, obstacles);
    let placed = place_in_fitting_gap(preferred_left, &gaps, width)?;
    let safe_clearance = clearance.max(0.0);
    let reserved = HorizontalSpan {
        start: placed - safe_clearance,
        end: placed + width + safe_clearance,
    };
    if !reserved.start.is_finite() || !reserved.end.is_finite() {
        return None;
    }
    obstacles.push(reserved);
    Some(placed)
}

// Confere dimensões usadas pelas funções de posicionamento para rejeitar números inválidos antes do cálculo.
// `widget_width` e `available_width` precisam estar na mesma unidade e respeitar os limites do módulo.
// Rejeita dimensões inválidas antes das operações de posicionamento do widget.
// - `widget_width`: largura positiva do widget.
// - `available_width`: espaço total do canvas, na mesma unidade.
fn valid_canvas_and_widget(widget_width: f64, available_width: f64) -> bool {
    widget_width.is_finite()
        && available_width.is_finite()
        && widget_width > 0.0
        && widget_width <= MAX_WIDGET_WIDTH
        && available_width >= 0.0
}

// Confere se as quatro bordas do retângulo podem participar de operações geométricas.
// Parâmetro `rectangle`: retângulo pequeno recebido por cópia e não alterado nesta validação.
fn rect_is_finite(rectangle: ScreenRectangle) -> bool {
    rectangle.left.is_finite()
        && rectangle.top.is_finite()
        && rectangle.right.is_finite()
        && rectangle.bottom.is_finite()
}
