class Report
  def render
    lines = header
    lines.concat(rows)
    lines.join("\n")
  end

  def header
    lines = []
    lines << "Header"
    lines << "=" * 20
    lines
  end
end
