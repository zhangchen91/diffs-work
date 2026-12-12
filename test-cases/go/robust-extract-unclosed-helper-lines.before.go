func (p *Paths) GetTargetLanguageBasePath() string {
	if p.Cfg.IsMultihost() {
	}
	return p.GetLanguagePrefix()
}

func (p *Paths) GetLanguagePrefix() string {
	return p.Cfg.LanguagePrefix()
