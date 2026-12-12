class Account
  def balance
    @balance
  end

  def owner
    @owner
  end

  def total
    balance + 1
  end

  private

  def secret
    42
  end
end
