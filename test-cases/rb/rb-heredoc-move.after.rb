class Repo
  def query
    sql = <<~SQL
      SELECT *
      FROM users
      WHERE active
    SQL
    run(sql)
  end

  def count
    1
  end

  def name
    "repo"
  end
end
